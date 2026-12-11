// server.js - Tiny LiveKit token server for the classroom (CommonJS)

const express = require("express");
const { AccessToken } = require("livekit-server-sdk");
const crypto = require("crypto");
const fs = require("node:fs");
const { isIPv4 } = require("node:net");
const os = require("node:os");
const path = require("path");
const qrcode = require("qrcode-generator");

const app = express();
const PORT = 3000;
const studentJoinFile = path.join(__dirname, "student-join-ip.txt");
const wifiJoinFile = path.join(__dirname, "wifi-join-settings.json");

// Same API key/secret you put in classroom.yaml
const API_KEY = "CLASSROOM_KEY";
const API_SECRET = "devsecret";
const ROOM_NAME = "classroom";

// Serve static files from ./public
app.use(express.static("public"));

// Default route points to the student listener UI
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "student.html"));
});

function isClassroomIP(ip) {
  if (typeof ip !== "string" || !isIPv4(ip)) return false;

  const firstOctet = Number(ip.split(".")[0]);
  return firstOctet > 0 && firstOctet < 224 && firstOctet !== 127;
}

function studentJoinCode(ip) {
  if (!ip) return { ip: "", url: "", qrCode: "" };

  const url = `http://${ip}:${PORT}/`;
  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  return { ip, url, qrCode: qr.createDataURL(8, 32) };
}

function isHostRequest(req) {
  return req.socket.remoteAddress === req.socket.localAddress;
}

function writeLocalSetting(file, content) {
  const temporaryFile = `${file}.tmp`;
  fs.writeFileSync(temporaryFile, content, { encoding: "utf8", mode: 0o600 });
  fs.renameSync(temporaryFile, file);
}

app.get("/teacher/student-join", (req, res) => {
  let savedIP = "";
  try {
    savedIP = fs.readFileSync(studentJoinFile, "utf8").trim();
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  const addresses = [...new Set(Object.values(os.networkInterfaces()).flat()
    .filter(({ address, internal }) => !internal && isClassroomIP(address))
    .map(({ address }) => address))];
  const connectionIP = req.socket.localAddress.replace(/^::ffff:/, "");
  const detectedIP = addresses.includes(connectionIP) ? connectionIP : addresses.length === 1 ? addresses[0] : "";
  const isSaved = isClassroomIP(savedIP);

  res.set("Cache-Control", "no-store").json({
    ...studentJoinCode(isSaved ? savedIP : detectedIP),
    addresses,
    isSaved,
    canEdit: isHostRequest(req),
  });
});

app.put("/teacher/student-join", express.json({ limit: "1kb" }), (req, res) => {
  if (!isHostRequest(req)) {
    return res.status(403).json({ error: "Edit the address from the computer running the classroom server." });
  }

  const ip = req.body?.ip;
  if (!isClassroomIP(ip)) {
    return res.status(400).json({ error: "Enter a valid classroom IPv4 address, such as 192.168.0.1." });
  }

  const joinCode = studentJoinCode(ip);
  try {
    writeLocalSetting(studentJoinFile, `${ip}\n`);
  } catch (error) {
    console.error("Could not save the student join address:", error);
    return res.status(500).json({ error: "The server could not save the address. Try again." });
  }

  res.json(joinCode);
});

// Saved Wi-Fi settings include the password. Serve them only to the teacher computer.
app.all("/teacher/wifi-settings", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (!isHostRequest(req) || req.get("Forwarded") || req.get("X-Forwarded-For")) {
    return res.sendStatus(403);
  }
  next();
});

app.get("/teacher/wifi-settings", (req, res) => {
  try {
    res.json(JSON.parse(fs.readFileSync(wifiJoinFile, "utf8")));
  } catch (error) {
    if (error.code === "ENOENT") {
      return res.json({ ssid: "", password: "", security: "WPA", hidden: false });
    }
    console.error("Could not load Wi-Fi settings:", error.code || error.name);
    res.status(500).json({ error: "The server could not load the saved Wi-Fi settings." });
  }
});

app.put("/teacher/wifi-settings", express.json({ limit: "2kb" }), (req, res) => {
  const { ssid, password, security, hidden } = req.body || {};
  if (typeof ssid !== "string" || Buffer.byteLength(ssid, "utf8") > 32 ||
      typeof password !== "string" || password.length > 64 ||
      !["WPA", "SAE", "nopass"].includes(security) || typeof hidden !== "boolean") {
    return res.status(400).json({ error: "Check the Wi-Fi settings and try again." });
  }

  const settings = { ssid, password: security === "nopass" ? "" : password, security, hidden };
  try {
    writeLocalSetting(wifiJoinFile, `${JSON.stringify(settings)}\n`);
  } catch (error) {
    console.error("Could not save Wi-Fi settings:", error.code || error.name);
    return res.status(500).json({ error: "The server could not save the Wi-Fi settings." });
  }
  res.sendStatus(204);
});

// ---- TEACHER TOKEN ----
app.get("/token/teacher", async (req, res) => {
  const identity = "teacher";

  const at = new AccessToken(API_KEY, API_SECRET, {
    identity,
    ttl: "24h",
  });

  at.addGrant({
    room: ROOM_NAME,
    roomJoin: true,
    canPublish: true,
    canSubscribe: true,
  });

  res.json({
    identity,
    token: await at.toJwt(),
  });
});

// ---- STUDENT TOKEN (listen-only, unique identity) ----
app.get("/token/student", async (req, res) => {
  const identity = "student-" + crypto.randomBytes(4).toString("hex");

  const at = new AccessToken(API_KEY, API_SECRET, {
    identity,
    ttl: "24h",
  });

  at.addGrant({
    room: ROOM_NAME,
    roomJoin: true,
    canPublish: false,   // students are listeners only
    canSubscribe: true,
  });

  res.json({
    identity,
    token: await at.toJwt(),
  });
});

app.listen(PORT, () => {
  console.log(`Token server running at http://localhost:${PORT}`);
});
