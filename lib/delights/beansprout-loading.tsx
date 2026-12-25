import { BeansproutLine } from "./beansprout-line";
import styles from "./beansprout-loading.module.css";

function SleepyFace() {
  return (
    <g>
      <path d="M-32 -8 Q-38 -43 -30 -40 L-12 -26 Q0 -30 12 -26 L30 -40 Q38 -43 32 -8 C56 42 -56 42 -32 -8Z" />
      <path fill="url(#bean-clay)" stroke="none" d="M-29 -15L-30 -34L-19 -23ZM29 -15L30 -34L19 -23Z" />
      <path fill="#304751" stroke="none" d="M-13 -26L-6 -10L-6 -27L0 -7L6 -27L6 -10L13 -26Q0 -29 -13 -26M-35 -1L-24 5L-35 5M35 -1L24 5L35 5" />
      <ellipse cy="13" rx="18" ry="11" stroke="none" fill="url(#bean-paper)" />
      <path fill="none" d="M-22 -2q6 7 12 0M10 -2q6 7 12 0M-7 13q4 4 7 -2q3 6 7 2" />
      <path fill="url(#bean-clay)" d="M-4 7H4L0 11Z" />
      <path strokeWidth="1.5" d="M-18 9L-43 6M-18 13L-41 17M18 9L43 6M18 13L41 17" />
    </g>
  );
}

function Biscuits() {
  return (
    <>
      <path d="M32 120Q24 56 80 53Q136 56 128 120Z" />
      <ellipse cx="80" cy="93" rx="26" ry="31" stroke="none" fill="url(#bean-paper)" />
      <rect x="11" y="111" width="138" height="27" rx="13" fill="url(#bean-clay)" />
      <path stroke="#ffe0cc" strokeDasharray="4 6" d="M22 128H138" />
      <g className={styles.nod}>
        <g transform="translate(80 63)"><SleepyFace /></g>
      </g>
      {[56, 104].map(x => (
        <g key={x} transform={`translate(${x} 104)`}>
          <g className={styles.paw}>
            <path d="M-14 -15V0H14V-15" />
            <path d="M-13 -9H13M-13 -3H13" />
            <path fill="url(#bean-paper)" d="M-16 7C-16 -8 16 -8 16 7Q16 16 0 16Q-16 16 -16 7ZM-6 14V9M6 14V9" />
          </g>
        </g>
      ))}
    </>
  );
}

function CurledUp() {
  return (
    <g className={styles.spin}>
      <circle cx="80" cy="80" r="61" />
      <path stroke="none" fill="#304751" d="M80 19L91 41L89 20M105 25L103 52L115 30M128 42L110 62L134 52M140 67L118 77L141 79" />
      <ellipse cx="86" cy="89" rx="32" ry="30" fill="url(#bean-paper)" stroke="none" />
      <g transform="translate(59 76) rotate(-30)"><SleepyFace /></g>
      <path fill="none" strokeWidth="24" d="M131 91Q115 153 50 122Q37 115 49 109" />
      <path fill="none" stroke="url(#bean-tabby)" strokeWidth="19" d="M131 91Q115 153 50 122Q37 115 49 109" />
      <path strokeWidth="6" d="M119 97L134 104M109 111L121 123M94 119L98 135M77 120L73 136" />
    </g>
  );
}

const animations = { biscuits: Biscuits, curled: CurledUp };

export function BeansproutLoading({ label, animation = "biscuits" }: {
  label: string;
  animation?: keyof typeof animations;
}) {
  const Animation = animations[animation];
  return (
    <div className={styles.loading}>
      <svg filter="url(#bean-watercolor)" aria-hidden="true" viewBox="0 0 160 160" width="128" height="128"
        fill="url(#bean-tabby)" stroke="#304751" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <Animation />
      </svg>
      <p role="status">{label}</p>
      <div aria-hidden="true"><BeansproutLine scene="loading" /></div>
    </div>
  );
}
