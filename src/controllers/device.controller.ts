import type { RequestHandler } from "express";
import DeviceModel from "../models/device.model.js";
import ReadingModel from "../models/reading.model.js";
import HTTPError from "../utils/HTTPError.js";
import { emitToAll } from "../utils/socket.js";

const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

// POST /devices — the logged-in user registers a board as theirs
// body: { "deviceId": "esp-2e8d7e" }   ("name" is optional, defaults to the deviceId)
export const registerDevice: RequestHandler = async (req, res) => {
  const { deviceId, name } = req.body ?? {};

  if (typeof deviceId !== "string" || !deviceId.trim()) {
    throw new HTTPError("deviceId is required", 400);
  }

  try {
    const device = await DeviceModel.create({
      deviceId,
      name: typeof name === "string" && name.trim() ? name : deviceId,
      owner: req.user!.id, // set by isAuthenticated from the JWT
    });

    res.status(201).json({
      _id: device._id,
      deviceId: device.deviceId,
      name: device.name,
      createdAt: device.createdAt,
    });
  } catch (error) {
    // 11000 = MongoDB duplicate key (this deviceId is already registered)
    if ((error as { code?: number }).code === 11000) {
      throw new HTTPError("This device is already registered", 409);
    }
    throw error;
  }
};

// POST /devices/readings — called by the board (D1 Mini), no login
// body: { "device": "esp-2e8d7e", "distance_mm": 40, "height_cm": 7.2, "percent": 69, "ml": 318 }
export const receiveReading: RequestHandler = async (req, res) => {
  const { device, distance_mm, height_cm, percent, ml } = req.body ?? {};

  if (typeof device !== "string" || !device.trim()) {
    throw new HTTPError("device is required", 400);
  }
  if (![distance_mm, height_cm, percent, ml].every(isNumber)) {
    throw new HTTPError(
      "distance_mm, height_cm, percent and ml must be numbers",
      400,
    );
  }
  if (percent < 0 || percent > 100) {
    throw new HTTPError("percent must be between 0 and 100", 400);
  }

  // Only registered devices can send readings
  const found = await DeviceModel.findOne({
    deviceId: device.trim().toLowerCase(),
  });
  if (!found) {
    throw new HTTPError("Unknown device", 404);
  }

  const reading = {
    percent,
    ml,
    heightCm: height_cm,
    distanceMm: distance_mm,
  };
  const now = new Date();

  // 1) save the new reading  2) delete the device's older ones (keep only the latest)
  //    3) latest value on the device (for the dashboard)
  const saved = await ReadingModel.create({
    timestamp: now,
    device: found._id,
    ...reading,
  });
  await ReadingModel.deleteMany({ device: found._id, _id: { $ne: saved._id } });
  await DeviceModel.updateOne(
    { _id: found._id },
    { lastReading: { ...reading, at: now } },
  );

  // 4) push it live to the open dashboards (same shape as GET /devices/readings)
  emitToAll("reading", {
    _id: saved._id,
    timestamp: now,
    device: { _id: found._id, deviceId: found.deviceId, name: found.name },
    ...reading,
  });

  // Reply only after it's saved, so 201 means "stored for sure"
  res.status(201).json({ message: "Reading saved" });
};

// Level thresholds (percent) for the categories in GET /devices/readings
const CRITICAL_BELOW = 20;
const WARNING_BELOW = 40;

// GET /devices/readings — readings split by level, newest first (logged-in user, treated as admin for now)
//   { critical: [...] (< 20%), warning: [...] (20–39%), ok: [...] (40%+) }
// optional query: ?deviceId=esp-2e8d7e  &limit=100 (max 1000)
export const getReadings: RequestHandler = async (req, res) => {
  const { deviceId, limit } = req.query;

  // The readings table can grow very large, so never return everything at once
  const max = Math.min(Math.max(Number(limit) || 100, 1), 1000);

  const filter: Record<string, unknown> = {};
  if (typeof deviceId === "string" && deviceId.trim()) {
    const device = await DeviceModel.findOne({
      deviceId: deviceId.trim().toLowerCase(),
    });
    if (!device) {
      throw new HTTPError("Unknown device", 404);
    }
    filter.device = device._id;
  }

  const [result] = await ReadingModel.aggregate([
    { $match: filter },
    { $sort: { timestamp: -1 } },
    { $limit: max },
    // include the device's ID and name (like populate)
    {
      $lookup: {
        from: DeviceModel.collection.name,
        localField: "device",
        foreignField: "_id",
        pipeline: [{ $project: { deviceId: 1, name: 1 } }],
        as: "device",
      },
    },
    { $set: { device: { $ifNull: [{ $first: "$device" }, null] } } }, // null if the device was deleted
    // split into the three categories
    {
      $facet: {
        critical: [{ $match: { percent: { $lt: CRITICAL_BELOW } } }],
        warning: [
          { $match: { percent: { $gte: CRITICAL_BELOW, $lt: WARNING_BELOW } } },
        ],
        ok: [{ $match: { percent: { $gte: WARNING_BELOW } } }],
      },
    },
  ]);

  res.status(200).json(result);
};
