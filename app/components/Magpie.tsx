/**
 * 小鵲（台灣藍鵲，PLAN.md §8 第 11 步）：標誌與四種姿勢，純 SVG，Server 與 Client Component 都能用。
 * 小鵲只出現在頁首、首頁、讀取中、查不到與回答頭像，不出現在條文卡片與頁尾聲明。
 */

const BLUE = '#2E63B8';
const BLUE_LIGHT = '#4A7CCB';
const WING = '#244F98';
const BELLY = '#A9BEDD';
const INK = '#1A1D24';
const BEAK = '#D8402B';
const EYE = '#F2C230';

/** 有 label 時當成圖片給螢幕閱讀器，沒有時是裝飾。 */
function a11y(label?: string) {
  return label ? { role: 'img' as const, 'aria-label': label } : { 'aria-hidden': true as const };
}

/** 標誌：身體、頭、嘴、尾巴。detailed=false（16–24 像素）時省略眼睛與尾羽白斑。 */
export function MagpieMark({ size = 32, detailed = true, label, className }: { size?: number; detailed?: boolean; label?: string; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" className={className} {...a11y(label)}>
      <g transform="rotate(45 16 30)">
        <rect x="12" y="28" width="8" height="20" rx="4" fill={BLUE} />
        {detailed && <circle cx="16" cy="44" r="2" fill="#FFFFFF" />}
      </g>
      <ellipse cx="25" cy="27" rx="13" ry="9.5" transform="rotate(-25 25 27)" fill={BLUE} />
      <circle cx="33" cy="15" r="8" fill={INK} />
      <path d="M40 13 L47 16 L40 19 Z" fill={BEAK} />
      {detailed && <circle cx="35.5" cy="13.5" r="2" fill={EYE} />}
    </svg>
  );
}

export type MagpiePose = 'idle' | 'typing' | 'flying' | 'delivering' | 'notFound';

function Tail() {
  return (
    <>
      <g transform="rotate(60 96 150)">
        <rect x="88" y="146" width="18" height="78" rx="9" fill={BLUE_LIGHT} />
        <rect x="88" y="196" width="18" height="8" fill={INK} />
        <rect x="88" y="204" width="18" height="20" rx="9" fill="#FFFFFF" />
      </g>
      <g transform="rotate(46 96 150)">
        <rect x="86" y="146" width="20" height="96" rx="10" fill={BLUE} />
        <rect x="86" y="214" width="20" height="8" fill={INK} />
        <rect x="86" y="222" width="20" height="20" rx="10" fill="#FFFFFF" />
      </g>
    </>
  );
}

function Body() {
  return (
    <>
      <ellipse cx="132" cy="128" rx="56" ry="40" transform="rotate(-22 132 128)" fill={BLUE} />
      <ellipse cx="154" cy="142" rx="28" ry="18" transform="rotate(-22 154 142)" fill={BELLY} />
    </>
  );
}

function FoldedWing({ className }: { className?: string }) {
  return (
    <g className={className}>
      <ellipse cx="118" cy="126" rx="42" ry="22" transform="rotate(-18 118 126)" fill={WING} />
      <circle cx="84" cy="140" r="4" fill="#FFFFFF" />
      <circle cx="95" cy="145" r="4" fill="#FFFFFF" />
      <circle cx="106" cy="148" r="4" fill="#FFFFFF" />
    </g>
  );
}

/** 舉起的翅膀；預設一直拍動（找資料中），首頁待機改用伸展的動畫。 */
function RaisedWing({ className = 'magpie-wing' }: { className?: string }) {
  return (
    <g className={className}>
      <path d="M108 120 C 92 72, 116 36, 152 24 C 148 62, 142 96, 130 124 Z" fill={WING} />
      <circle cx="146" cy="34" r="4" fill="#FFFFFF" />
      <circle cx="142" cy="48" r="4" fill="#FFFFFF" />
      <circle cx="138" cy="62" r="4" fill="#FFFFFF" />
    </g>
  );
}

function Head({ eyesClosed = false }: { eyesClosed?: boolean }) {
  return (
    <>
      <ellipse cx="170" cy="100" rx="26" ry="24" fill={INK} />
      <circle cx="184" cy="78" r="30" fill={INK} />
      {eyesClosed ? (
        <path d="M188 74 Q194 80 200 74" stroke={EYE} strokeWidth="3" fill="none" strokeLinecap="round" />
      ) : (
        <g className="magpie-eye">
          <circle cx="194" cy="72" r="7" fill={EYE} />
          <circle cx="195" cy="72" r="3.6" fill={INK} />
          <circle cx="196.5" cy="70.5" r="1.4" fill="#FFFFFF" />
        </g>
      )}
      <path d="M210 74 L240 84 L210 92 Z" fill={BEAK} />
    </>
  );
}

function Perch() {
  return <path d="M80 202 L230 202" stroke="#D5DBE5" strokeWidth="6" strokeLinecap="round" />;
}

/** 腳：從腹部下方伸出，三根腳趾朝前、一根朝後抓住樹枝（停在輸入框上時就是抓著輸入框上緣） */
function Legs() {
  return (
    <g stroke={BEAK} strokeLinecap="round" strokeLinejoin="round" fill="none">
      <path d="M142 160 L139 198 M156 156 L157 198" strokeWidth="5" />
      <path d="M139 198 L152 199.5 M139 198 L149 204 M139 198 L128 200 M157 198 L170 199.5 M157 198 L167 204 M157 198 L146 200" strokeWidth="3" />
    </g>
  );
}

/** 叼在嘴上的條文卡片 */
function CarriedCard() {
  return (
    <g transform="rotate(10 236 100)">
      <rect x="216" y="86" width="38" height="28" rx="4" fill="#FFFFFF" stroke="#1E3F78" strokeWidth="2" />
      <path d="M223 96 L247 96 M223 104 L240 104" stroke={BEAK} strokeWidth="2.5" strokeLinecap="round" />
    </g>
  );
}

/**
 * 待機的小鵲：呼吸、眨眼、張望、擺尾（globals.css 的 .magpie-idle，減少動態效果時停止）。
 * 首頁（wings）另外每隔一段時間伸展翅膀、整理羽毛，滑鼠移上去會輕跳並拍翅膀；輸入框上的小鵲只眨眼、張望。
 */
function IdleMagpie({ label, className, branch, wings }: { label?: string; className?: string; branch: boolean; wings: boolean }) {
  return (
    <svg viewBox="0 0 260 240" className={`magpie-idle ${wings ? 'magpie-hoverable' : ''} ${className ?? ''}`} {...a11y(label)}>
      {branch && <Perch />}
      <g className="magpie-hop">
        <g className="magpie-tail">
          <Tail />
        </g>
        <Legs />
        <g className="magpie-breath">
          <Body />
          {wings ? (
            <>
              <FoldedWing className="magpie-folded" />
              <RaisedWing className="magpie-stretch" />
            </>
          ) : (
            <FoldedWing />
          )}
        </g>
        <g className="magpie-head">
          <Head />
        </g>
      </g>
    </svg>
  );
}

const HEAD_TILT: Partial<Record<MagpiePose, string>> = {
  typing: 'rotate(16 172 104)',
  notFound: 'rotate(24 172 104)',
};

/**
 * 完整的小鵲。姿勢對應系統狀態：idle 待機、typing 看輸入的文字、flying 找資料中、delivering 送來條文、notFound 查不到。
 * - animated：待機時會動（只用在 idle）；wings 決定要不要伸展翅膀（首頁要，輸入框上不要）
 * - branch：畫樹枝；停在輸入框上時不畫，輸入框的上緣就是樹枝
 * - carrying：叼著條文卡片（飛回來的時候）
 * flying 的翅膀會拍動（globals.css 的 .magpie-wing）。減少動態效果時動畫都停止。
 */
export function Magpie({
  pose,
  label,
  className,
  animated = false,
  wings = true,
  branch = true,
  carrying = false,
}: {
  pose: MagpiePose;
  label?: string;
  className?: string;
  animated?: boolean;
  wings?: boolean;
  branch?: boolean;
  carrying?: boolean;
}) {
  if (pose === 'idle' && animated) return <IdleMagpie label={label} className={className} branch={branch} wings={wings} />;
  const flying = pose === 'flying';
  const tilt = HEAD_TILT[pose];
  return (
    <svg viewBox="0 0 260 240" className={className} {...a11y(label)}>
      {!flying && branch && <Perch />}
      {flying && <path d="M24 96 L56 96 M14 118 L52 118 M28 140 L56 140" stroke="#D5DBE5" strokeWidth="4" strokeLinecap="round" />}
      <Tail />
      {!flying && <Legs />}
      <Body />
      {flying ? <RaisedWing /> : <FoldedWing />}
      {tilt ? (
        <g transform={tilt}>
          <Head eyesClosed={pose === 'notFound'} />
        </g>
      ) : (
        <Head />
      )}
      {(pose === 'delivering' || carrying) && <CarriedCard />}
      {pose === 'notFound' && branch && <rect x="196" y="160" width="40" height="30" rx="4" fill="none" stroke="#9AA6B8" strokeWidth="2" strokeDasharray="5 4" />}
    </svg>
  );
}

/** 小鵲出門找條文時，停的位置留下的一根羽毛 */
export function Feather({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 30 14" className={className} aria-hidden="true">
      <ellipse cx="15" cy="7" rx="14" ry="5" transform="rotate(-12 15 7)" fill={BLUE} />
      <path d="M3 9 L27 5" stroke={BELLY} strokeWidth="1.5" />
    </svg>
  );
}
