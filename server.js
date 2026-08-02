const express = require("express");
const si = require("systeminformation");
const { exec } = require("child_process");
const fs = require("fs");
const path = require("path");
const os = require("os");

const app = express();
const PORT = 3847;
const TEMPS_FILE = path.join(__dirname, "data", "temps.json");

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

function readOhmData() {
  let retries = 3;
  while (retries > 0) {
    try {
      let raw = fs.readFileSync(TEMPS_FILE, "utf8");
      if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1);
      return JSON.parse(raw);
    } catch (e) {
      retries--;
      if (retries === 0) {
        return { main: null, cores: [], gpu: [], hdd: [], motherboard: [], power: [] };
      }
      // Sync sleep 50ms before retry
      const limit = Date.now() + 50;
      while (Date.now() < limit) {}
    }
  }
}

app.get("/api/stats", async (req, res) => {
  try {
    const [
      cpu,
      cpuLoad,
      cpuTemp,
      mem,
      disks,
      fsSize,
      networkInterfaces,
      networkStats,
      osInfo,
      graphics,
      processes,
      time,
    ] = await Promise.all([
      si.cpu(),
      si.currentLoad(),
      si.cpuTemperature(),
      si.mem(),
      si.diskLayout(),
      si.fsSize(),
      si.networkInterfaces(),
      si.networkStats(),
      si.osInfo(),
      si.graphics(),
      si.processes(),
      si.time(),
    ]);

    const ohm = readOhmData();

    let tempMain = ohm.main != null ? ohm.main : cpuTemp.main;
    let tempCores = ohm.cores && ohm.cores.length ? ohm.cores : cpuTemp.cores;

    const topProcesses = processes.list
      .sort((a, b) => b.cpu - a.cpu)
      .slice(0, 10)
      .map((p) => ({
        name: p.name,
        pid: p.pid,
        cpu: p.cpu,
        mem: p.mem,
        memRss: p.memRss,
        command: p.command ? p.command.substring(0, 80) : "",
      }));

    const gpuControllers = graphics.controllers.map((g, i) => {
      let gpuTemp = g.temperatureGpu;
      if (gpuTemp == null && ohm.gpu && ohm.gpu.length > 0) {
        const ohmGpu = ohm.gpu.find((t) => t.id && t.id.includes(`/gpu/${i}`));
        if (ohmGpu) gpuTemp = ohmGpu.value;
        else if (ohm.gpu[0]) gpuTemp = ohm.gpu[0].value;
      }
      return {
        vendor: g.vendor,
        model: g.model,
        vram: g.vram,
        temperatureGpu: gpuTemp,
        fanSpeed: g.fanSpeed,
        memoryTotal: g.memoryTotal,
        memoryUsed: g.memoryUsed,
        memoryFree: g.memoryFree,
        utilizationGpu: g.utilizationGpu,
      };
    });

    const result = {
      timestamp: Date.now(),
      cpu: {
        manufacturer: cpu.manufacturer,
        brand: cpu.brand,
        speed: cpu.speed,
        speedMax: cpu.speedMax,
        cores: cpu.cores,
        physicalCores: cpu.physicalCores,
        processors: cpu.processors,
        currentLoad: cpuLoad.currentLoad,
        cpuLoadPerCore: cpuLoad.cpus.map((c) => c.load),
        temperature: tempMain,
        temperaturePerCore: tempCores,
      },
      memory: {
        total: mem.total,
        used: mem.used,
        free: mem.free,
        active: mem.active,
        available: mem.available,
        swapTotal: mem.swaptotal,
        swapUsed: mem.swapused,
        swapFree: mem.swapfree,
        usagePercent: ((mem.used / mem.total) * 100).toFixed(1),
      },
      disk: {
        layout: disks.map((d) => ({
          device: d.device,
          type: d.type,
          name: d.name,
          size: d.size,
        })),
        filesystems: fsSize.map((fs) => ({
          fs: fs.fs,
          type: fs.type,
          size: fs.size,
          used: fs.used,
          available: fs.available,
          mount: fs.mount,
          usePercent: fs.use,
        })),
      },
      network: {
        interfaces: networkInterfaces
          .filter((n) => !n.internal)
          .map((n) => ({
            iface: n.iface,
            ip4: n.ip4,
            ip6: n.ip6,
            mac: n.mac,
            type: n.type,
            speed: n.speed,
            operstate: n.operstate,
          })),
        stats: networkStats.map((n) => ({
          iface: n.iface,
          rxBytes: n.rx_bytes,
          txBytes: n.tx_bytes,
          rxSec: n.rx_sec,
          txSec: n.tx_sec,
        })),
      },
      os: {
        platform: osInfo.platform,
        distro: osInfo.distro,
        release: osInfo.release,
        arch: osInfo.arch,
        hostname: os.hostname(),
        kernel: osInfo.kernel,
        uptime: os.uptime(),
      },
      gpu: gpuControllers,
      processes: topProcesses,
      temperatures: {
        hdd: ohm.hdd || [],
        motherboard: ohm.motherboard || [],
      },
      power: ohm.power || [],
      time: {
        uptime: time.uptime,
        timezone: time.timezone,
        timezoneName: time.timezoneName,
      },
    };

    res.json(result);
  } catch (err) {
    console.error("Error fetching stats:", err);
    res.status(500).json({ error: "Failed to fetch system stats" });
  }
});

app.post("/api/shutdown", (req, res) => {
  exec("shutdown /s /t 5", (err) => {
    if (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
    res.json({ success: true, message: "Server akan dimatikan dalam 5 detik" });
  });
});

app.post("/api/restart", (req, res) => {
  exec("shutdown /r /t 5", (err) => {
    if (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
    res.json({ success: true, message: "Server akan direstart dalam 5 detik" });
  });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Dashboard pemantau server berjalan di http://0.0.0.0:${PORT}`);
  console.log(`Akses lokal: http://localhost:${PORT}`);
  console.log(`TEMPS_FILE path: ${TEMPS_FILE}`);
  console.log(`TEMPS_FILE exists: ${fs.existsSync(TEMPS_FILE)}`);
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === "IPv4" && !net.internal) {
        console.log(`Akses jaringan/Tailscale: http://${net.address}:${PORT}`);
      }
    }
  }
});
