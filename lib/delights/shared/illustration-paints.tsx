// Reuse the same pigment washes across all inline artwork and repeated schedule cards.
const washes = {
  tabby: ["#deddd2", "#91a4a6", "#61737e"],
  paper: ["#fffefa", "#fff9ec", "#e0eae4"],
  clay: ["#ffdfbd", "#eea08c", "#c4645b"],
  ochre: ["#fff0ba", "#f2c680", "#c48456"],
  cocoa: ["#ddb990", "#aa7057", "#704438"],
  sage: ["#d9e5b5", "#91be97", "#478476"],
  teal: ["#c6e5da", "#78b8b0", "#357982"],
} as const;

export function IllustrationPaints() {
  return (
    <svg aria-hidden="true" width="0" height="0" style={{ position: "absolute" }}>
      <defs>
        {/* Break up the ink edge and pool a little pigment inside the painted silhouette. */}
        <filter id="bean-watercolor" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency=".14" numOctaves="3" result="grain" />
          <feDisplacementMap in="SourceGraphic" in2="grain" scale="1.8" xChannelSelector="R" yChannelSelector="G" result="ink" />
          <feColorMatrix in="grain" values="0 0 0 0 .12  0 0 0 0 .24  0 0 0 0 .31  .64 0 0 0 -.26" />
          <feComposite in2="ink" operator="atop" />
        </filter>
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
