// Inspect APP1 Exif and the primary IFD GPS pointer. Do not read coordinates.
export async function jpegReport(blob) {
  const view = new DataView(await blob.arrayBuffer());
  if (view.byteLength < 2 || view.getUint16(0) !== 0xffd8) return "EXIF/GPS check covers JPEG files only.";
  let offset = 2, exif = false, gps = false;
  while (offset < view.byteLength) {
    if (view.getUint8(offset++) !== 255) return "Malformed JPEG header. EXIF/GPS status unknown.";
    while (offset < view.byteLength && view.getUint8(offset) === 255) offset++;
    if (offset >= view.byteLength) return "Incomplete JPEG header.";
    const marker = view.getUint8(offset++);
    if (marker === 0xda || marker === 0xd9) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > view.byteLength) return "Incomplete JPEG header.";
    const length = view.getUint16(offset);
    const end = offset + length, payload = offset + 2;
    if (length < 2 || end > view.byteLength) return "Incomplete JPEG segment.";
    if (marker === 0xe1 && length >= 8 && view.getUint32(payload) === 0x45786966 && view.getUint16(payload+4) === 0) {
      exif = true;
      const tiff = payload + 6;
      if (tiff + 8 > end) return "EXIF present. GPS directory unreadable.";
      const order = view.getUint16(tiff);
      const le = order === 0x4949;
      const dir = tiff + view.getUint32(tiff+4,le);
      if ((!le && order !== 0x4d4d) || view.getUint16(tiff+2,le) !== 42 || dir < tiff+8 || dir+2 > end) return "EXIF present. GPS directory unreadable.";
      const count = view.getUint16(dir,le);
      if (dir+2+count*12 > end) return "EXIF present. GPS directory unreadable.";
      for (let i = 0; i < count; i++) {
        const entry = dir + 2 + i * 12;
        if (view.getUint16(entry,le) !== 0x8825) continue;
        const gpsDir = tiff + view.getUint32(entry+8,le);
        if (view.getUint16(entry+2,le) !== 4 || view.getUint32(entry+4,le) !== 1 || gpsDir < tiff+8 || gpsDir+2 > end ||
            gpsDir+6+view.getUint16(gpsDir,le)*12 > end) return "EXIF present. GPS directory unreadable.";
        gps = true;
      }
    }
    offset = end;
  }
  return `EXIF: ${exif ? "present" : "absent"} · GPS directory: ${gps ? "present" : "absent"}.`;
}
