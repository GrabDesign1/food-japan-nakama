/**
 * 仲間マルシェのロゴ。2026-11-29。
 * 元データ：public/marche-logo.png（2172×724＝ちょうど3:1）。
 *
 * ⚠️⚠️ **ヘッダーでロゴ全体を使わないこと。**
 *    このロゴは「仲間マルシェ／NAKAMA MARCHE／フードジャパンサミットから生まれた、食のEC／金の線」
 *    の4段組み。ヘッダーの高さ（34px前後）に全体を収めると、
 *    キャッチコピーが潰れて**読めない汚れ**にしか見えない。
 *    そこで上段（ロゴタイプ＋欧文）だけを切り出して使う。
 * ⚠️ 切り出し率 62% は実データを見て決めた値。ロゴを差し替えたらここも測り直すこと。
 * ⚠️⚠️ **元のPNGは背景が透過していない（白地）。** そのまま置くと、白でない地の上で
 *    白い箱が浮いて見える（実際に浮いた）。`mix-blend-multiply` で白を地に溶かしている。
 *    これは**明るい地の上でしか成り立たない**。暗い背景に載せるときは透過PNGを作ること。
 */
import Image from "next/image";

const SRC = "/marche-logo.png";
const W = 2172;
const H = 724;

/** 上から何%までを「ロゴタイプ＋欧文」とみなすか（実測）。 */
const WORDMARK_RATIO = 0.62;
/** 切り出したときの縦横比 */
const WORDMARK_ASPECT = W / (H * WORDMARK_RATIO); // ≒ 4.84

export function MarcheLogo({
  /** wordmark＝上段だけ（ヘッダー用）／ full＝キャッチコピーまで全部（ヒーロー用） */
  variant = "wordmark",
  /** 表示する高さ（px） */
  height = 34,
  priority = false,
}: {
  variant?: "wordmark" | "full";
  height?: number;
  priority?: boolean;
}) {
  if (variant === "full") {
    return (
      <Image
        src={SRC}
        alt="仲間マルシェ ― フードジャパンサミットから生まれた、食のEC"
        width={W}
        height={H}
        priority={priority}
        sizes="(max-width: 1024px) 70vw, 360px"
        className="h-auto w-full max-w-[210px] mix-blend-multiply sm:max-w-[280px] lg:max-w-[360px]"
      />
    );
  }

  const boxW = Math.round(height * WORDMARK_ASPECT);
  return (
    <span
      className="relative block overflow-hidden"
      style={{ width: boxW, height }}
      aria-hidden={false}
    >
      <Image
        src={SRC}
        alt="仲間マルシェ"
        width={W}
        height={H}
        priority={priority}
        sizes="200px"
        className="mix-blend-multiply"
        style={{ width: boxW, height: Math.round(boxW / (W / H)), maxWidth: "none" }}
      />
    </span>
  );
}
