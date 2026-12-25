import type { Delivery } from "../procedures";
import styles from "./desk.module.css";

export function DeskCalendar({ loose }: { loose: boolean }) {
  return <g fill="url(#bean-paper)">
    <path d="M107 94L116 48H151L161 94Z" fill="url(#bean-clay)" />
    <rect x="106" y="48" width="46" height="45" rx="4" />
    <path fill="url(#bean-clay)" d="M106 60V51Q106 48 110 48H148Q152 48 152 52V60Z" />
    <path d="M116 44V52M128 44V52M140 44V52" strokeWidth="3.5" />
    <path d="M122 79Q129 66 136 79Q140 86 129 83Q118 86 122 79Z" fill="url(#bean-cocoa)" stroke="none" />
    {[119, 125, 132, 139].map((x, index) =>
      <circle key={x} cx={x} cy={index === 0 || index === 3 ? 73 : 68} r="3"
        stroke="none" fill={index === 2 ? "#e79ca0" : "#835646"} />)}
    {loose && [0, 1, 2].map(i => <g key={i} className={styles.sheet}>
      <path d="M107 61H151V91Q129 96 107 91Z" />
      <path d="M115 69H143M115 76H137M115 83H126" stroke="#c4a798" />
    </g>)}
  </g>;
}

export function AuditBoard() {
  return <g transform="rotate(9 128 71)">
    <rect x="105" y="42" width="47" height="54" rx="4" fill="url(#bean-ochre)" />
    <path d="M110 47H147V91H110Z" fill="url(#bean-paper)" />
    <rect x="119" y="38" width="18" height="10" rx="3" fill="url(#bean-teal)" />
    <path d="M116 58H141M116 67H139M116 76H141" stroke="#d3b29e" />
    <path className={styles.notes} d="M116 56L121 52L124 56L133 53M116 65L127 61L132 65L141 62M116 74L121 71L130 74" fill="none" />
    <path className={styles.seal} d="M128 82L132 86L141 77" stroke="#a7473a" strokeWidth="3" fill="none" />
  </g>;
}

export function Yarn() {
  return <>
    <path className={styles.thread} pathLength="1" fill="none" stroke="#ac554f" strokeWidth="2.7"
      d="M159 95C99 103 149 39 102 28S67 76 124 71S136 32 108 53S83 93 130 87Q151 84 125 75" />
    <g className={styles.ball} stroke="#893e42">
      <circle cx="125" cy="75" r="20" fill="url(#bean-clay)" />
      <path fill="none" d="M110 63Q131 74 140 63M106 70Q118 77 129 74M110 87Q127 84 137 66M117 92Q128 91 143 71M130 94Q129 89 126 88M139 88L133 84M129 55L118 65M136 59L127 67" />
    </g>
  </>;
}

export function DeliveryApplication({ delivery }: { delivery: Delivery }) {
  return <g className={styles.form}>
    <path fill="url(#bean-paper)" d="M104 35H151L155 92Q130 97 104 94Z" />
    <path d="M111 43H144M111 48H125M111 76H146M111 81H135" stroke="#bf9b81" />
    <image href={`/delights/beansprout-${delivery}.svg`} x="107" y="50" width="43" height="23" />
    <path d="M113 90Q126 80 122 89Q132 81 129 89L146 87" stroke="#597f82" strokeWidth="1.3" fill="none" />
  </g>;
}
