// Reuse the same pigment washes across all inline artwork and repeated schedule cards.
const washes = {
  tabby: ["#deddd2", "#91a4a6", "#61737e"],
  paper: ["#fffefa", "#fff9ec", "#e0eae4"],
  clay: ["#ffdfbd", "#eea08c", "#c4645b"],
  ochre: ["#fff0ba", "#f2c680", "#c48456"],
  sage: ["#d9e5b5", "#91be97", "#478476"],
  teal: ["#c6e5da", "#78b8b0", "#357982"],
} as const;

export function IllustrationPaints() {
  return (
    <svg aria-hidden="true" width="0" height="0" style={{ position: "absolute" }}>
      <defs>
        {Object.entries(washes).map(([name, [light, middle, edge]]) => (
          <radialGradient key={name} id={`bean-${name}`} cx=".38" cy=".36" fx=".15" fy=".28" r=".76">
            <stop stopColor={light} />
            <stop offset=".46" stopColor={middle} />
            <stop offset=".82" stopColor={middle} stopOpacity=".82" />
            <stop offset="1" stopColor={edge} />
          </radialGradient>
        ))}
      </defs>
    </svg>
  );
}
