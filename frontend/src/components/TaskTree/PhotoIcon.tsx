/** The photo button's picture: a framed picture, a hill and the sun in it. */
export function PhotoIcon() {
  return (
    <svg viewBox="0 0 14 11" width="14" height="11" className="fill-current" shapeRendering="crispEdges" aria-hidden>
      {[
        [0, 0, 14, 2],
        [0, 0, 2, 11],
        [12, 0, 2, 11],
        [0, 9, 14, 2],
        [9, 3, 2, 2],
        [4, 6, 2, 1],
        [3, 7, 4, 2],
        [7, 7, 1, 2],
        [8, 6, 2, 3],
        [10, 7, 2, 2],
      ].map(([x, y, width, height], i) => (
        <rect key={i} x={x} y={y} width={width} height={height} />
      ))}
    </svg>
  );
}
