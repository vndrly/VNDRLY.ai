export function profileImageGeometry(
  width: number,
  height: number,
  square: boolean,
  zoom = 1,
  offset = { x: 0, y: 0 },
) {
  if (
    width <= 0 ||
    height <= 0 ||
    !Number.isFinite(width) ||
    !Number.isFinite(height)
  )
    throw Error("Image has no dimensions");
  const scale = Math.min(1, 1024 / Math.max(width, height)),
    side = Math.min(width, height) / zoom;
  return {
    outWidth: square ? 512 : Math.max(1, Math.round(width * scale)),
    outHeight: square ? 512 : Math.max(1, Math.round(height * scale)),
    side,
    x: Math.max(0, Math.min(width - side, (width - side) / 2 + offset.x)),
    y: Math.max(0, Math.min(height - side, (height - side) / 2 + offset.y)),
    needsCrop: square && Math.abs(width / height - 1) > 0.02,
  };
}
