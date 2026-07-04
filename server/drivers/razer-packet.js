/** Build 90-byte Razer USB HID feature report packets (openrazer/librazer protocol). */

let txCounter = 1;

export function buildPacket(command, args = []) {
  const packet = new Uint8Array(90);
  packet[0] = 0x00; // status: new
  packet[1] = (txCounter++ & 0xff) || 1; // USB transaction id (protocol requirement)
  packet[2] = 0x00; // remaining_packets lo
  packet[3] = 0x00; // remaining_packets hi
  packet[4] = 0x00; // protocol_type
  packet[5] = args.length; // data_size
  packet[6] = (command >> 8) & 0xff; // command_class
  packet[7] = command & 0xff; // command_id
  for (let i = 0; i < Math.min(args.length, 80); i++) {
    packet[8 + i] = args[i];
  }
  packet[88] = crc(packet);
  packet[89] = 0x00;
  return packet;
}

function crc(packet) {
  let x = 0;
  for (let i = 2; i <= 87; i++) x ^= packet[i];
  return x;
}

export function parsePacket(buf) {
  const data = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (data.length < 90) throw new Error(`Invalid packet size: ${data.length}`);
  return {
    status: data[0],
    id: data[1],
    command: (data[6] << 8) | data[7],
    dataSize: data[5],
    args: Array.from(data.slice(8, 8 + data[5])),
    raw: data,
  };
}

export const CMD = {
  SET_FAN_RPM: 0x0d01,
  GET_FAN_RPM: 0x0d81,
  SET_PERF_MODE: 0x0d02,
  GET_PERF_MODE: 0x0d82,
  SET_MAX_FAN_SPEED: 0x070f,
  GET_MAX_FAN_SPEED: 0x078f,
};

export const PerfMode = { Balanced: 0, Silent: 5, Custom: 4 };
export const FanMode = { Auto: 0, Manual: 1 };
export const ThermalZone = { Zone1: 0x01, Zone2: 0x02 };
export const FanZone = { Zone1: 0x01, Zone2: 0x02 };
export const MaxFanSpeed = { Disable: 0, Enable: 2 };

export function dutyToRpm(duty) {
  if (duty <= 0) return 0;
  return Math.round(2000 + (Math.min(100, duty) / 100) * 3000);
}

export function rpmToDuty(rpm) {
  if (rpm <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round(((rpm - 2000) / 3000) * 100)));
}
