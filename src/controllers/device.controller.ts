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

// Marks where mongoose-aggregate-paginate-v2 cuts the page in the pipeline
const PREPAGINATE = "__PREPAGINATE__" as const;

// Level thresholds (percent) for the categories in GET /devices/readings
const CRITICAL_BELOW = 20;
const WARNING_BELOW = 40;

// The percent range of each category: critical < 20%, warning 20–39%, ok 40%+
const STATUS_RANGES = {
  critical: { $lt: CRITICAL_BELOW },
  warning: { $gte: CRITICAL_BELOW, $lt: WARNING_BELOW },
  ok: { $gte: WARNING_BELOW },
} as const;

type ReadingStatus = keyof typeof STATUS_RANGES;
const isReadingStatus = (value: unknown): value is ReadingStatus =>
  typeof value === "string" && Object.hasOwn(STATUS_RANGES, value);

// Positive whole number from the query string, or the default if it's missing
function parsePositiveInt(value: unknown, name: string, fallback: number, max?: number) {
  if (value === undefined) return fallback;
  const n = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : NaN;
  if (!Number.isSafeInteger(n) || n < 1 || (max !== undefined && n > max)) {
    const range = max !== undefined ? `from 1 to ${max}` : "of 1 or more";
    throw new HTTPError(`${name} must be a whole number ${range}`, 400);
  }
  return n;
}

// GET /devices/readings?status=critical&page=1&limit=6 — one dashboard section (logged-in user)
//   status: critical | warning | ok (required)   page: from 1 (default 1)   limit: 1–50 (default 6)
// The latest reading of each of the user's devices in that category, lowest percent first.
// → { items: [...], page, limit, total }   (total = devices in that category, not on the page)
export const getReadings: RequestHandler = async (req, res) => {
  const { status } = req.query;
  if (!isReadingStatus(status)) {
    throw new HTTPError("status must be one of critical, warning, ok", 400);
  }
  const page = parsePositiveInt(req.query.page, "page", 1);
  const limit = parsePositiveInt(req.query.limit, "limit", 6, 50);

  // Only the user's own devices (this also leaves out readings of deleted devices)
  const deviceIds = await DeviceModel.find({ owner: req.user!.id }).distinct("_id");

  const result = await ReadingModel.aggregatePaginate(
    [
      { $match: { device: { $in: deviceIds } } },
      // latest reading per device (only one is kept, but group in case two arrive at once)
      { $sort: { timestamp: -1 } },
      { $group: { _id: "$device", reading: { $first: "$$ROOT" } } },
      { $replaceWith: "$reading" },
      { $match: { percent: STATUS_RANGES[status] } },
      // device._id breaks ties, so the order is stable when levels are equal.
      // (Sort here, not with the plugin's `sort` option: that one runs after the $lookup.)
      { $sort: { percent: 1, device: 1 } },

      // The plugin counts everything above this line (total) and takes the page here.
      // Without it, the plugin moves every $match to the start and the total would be wrong.
      PREPAGINATE,

      // Only for the readings on this page: include the device's ID and name (like populate)
      {
        $lookup: {
          from: DeviceModel.collection.name,
          localField: "device",
          foreignField: "_id",
          pipeline: [{ $project: { deviceId: 1, name: 1 } }],
          as: "device",
        },
      },
      { $set: { device: { $first: "$device" } } },
    ],
    { page, limit },
  );

  res.status(200).json({ items: result.docs, page, limit, total: result.totalDocs });
};
