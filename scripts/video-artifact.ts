interface Mp4Box {
  type: string;
  start: number;
  payloadStart: number;
  end: number;
}

function boxes(data: Buffer, start: number, end: number): Mp4Box[] {
  const result: Mp4Box[] = [];
  let offset = start;

  while (offset + 8 <= end) {
    let size = data.readUInt32BE(offset);
    const type = data.toString("ascii", offset + 4, offset + 8);
    let headerSize = 8;

    if (size === 1) {
      if (offset + 16 > end) break;
      size = Number(data.readBigUInt64BE(offset + 8));
      headerSize = 16;
    } else if (size === 0) {
      size = end - offset;
    }

    if (size < headerSize || offset + size > end) break;
    result.push({
      type,
      start: offset,
      payloadStart: offset + headerSize,
      end: offset + size,
    });
    offset += size;
  }

  return result;
}

function child(data: Buffer, parent: Mp4Box, type: string) {
  return boxes(data, parent.payloadStart, parent.end).find(
    (candidate) => candidate.type === type,
  );
}

function movieDurationSeconds(data: Buffer, moov: Mp4Box) {
  const mvhd = child(data, moov, "mvhd");
  if (!mvhd) throw new Error("MP4 is missing its movie header.");

  const version = data[mvhd.payloadStart];
  if (version === 0) {
    const timescale = data.readUInt32BE(mvhd.payloadStart + 12);
    const duration = data.readUInt32BE(mvhd.payloadStart + 16);
    return duration / timescale;
  }
  if (version === 1) {
    const timescale = data.readUInt32BE(mvhd.payloadStart + 20);
    const duration = Number(data.readBigUInt64BE(mvhd.payloadStart + 24));
    return duration / timescale;
  }
  throw new Error(`Unsupported MP4 movie-header version ${version}.`);
}

export function inspectMp4(data: Buffer) {
  const topLevel = boxes(data, 0, data.length);
  const ftyp = topLevel.find((box) => box.type === "ftyp");
  const moov = topLevel.find((box) => box.type === "moov");
  if (!ftyp || !moov) {
    throw new Error("Video is not a complete MP4 artifact.");
  }

  const handlers = new Set<string>();
  let width = 0;
  let height = 0;

  for (const track of boxes(data, moov.payloadStart, moov.end).filter(
    (box) => box.type === "trak",
  )) {
    const media = child(data, track, "mdia");
    const handler = media ? child(data, media, "hdlr") : undefined;
    if (!handler || handler.payloadStart + 12 > handler.end) continue;
    const handlerType = data.toString(
      "ascii",
      handler.payloadStart + 8,
      handler.payloadStart + 12,
    );
    handlers.add(handlerType);

    if (handlerType === "vide") {
      const trackHeader = child(data, track, "tkhd");
      if (trackHeader && trackHeader.end - trackHeader.payloadStart >= 8) {
        width = data.readUInt32BE(trackHeader.end - 8) / 65_536;
        height = data.readUInt32BE(trackHeader.end - 4) / 65_536;
      }
    }
  }

  return {
    majorBrand: data.toString(
      "ascii",
      ftyp.payloadStart,
      ftyp.payloadStart + 4,
    ),
    durationSeconds: Number(movieDurationSeconds(data, moov).toFixed(3)),
    width: Math.round(width),
    height: Math.round(height),
    hasVideo: handlers.has("vide"),
    hasAudio: handlers.has("soun"),
  };
}
