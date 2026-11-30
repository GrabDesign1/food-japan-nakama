// 公開時の必須チェック（純関数。actions と編集画面のバナーで共用）。
// 新規公開時だけ適用する（既存の公開中案件・買いたいは従来どおり）。
import { isFoodCategory, isGoodsCategory } from "@/lib/offering-taxonomy";

export type PublishCheckInput = {
  direction: string;
  category: string;
  title: string;
  seekingType?: string | null; // WANT: 募集タイプ
  usageContext?: string | null; // WANT: 使用目的・販売先
  area: string | null;
  amountValue: number | null;
  amountText: string | null;
  priceType: string | null;
  priceAmount: number | null;
  priceUnit: string | null;
  minOrderText: string | null;
  itemCondition: string | null;
  storageType: string | null;
  shelfLifeText: string | null;
  specification: string | null;
  supplyFrequency: string | null;
  deliveryMethods: string[];
  applicationDeadline: Date | null;
  description: string | null;
  featureDiff: string | null;
  usageIdeas: string | null;
  desiredPartner: string | null;
};

export function missingForPublish(o: PublishCheckInput): string[] {
  const missing: string[] = [];
  if (!o.title) missing.push("募集タイトル");
  if (o.direction !== "GIVE") {
    // 探している（WANT）：タイトル＋募集タイプ＋使用目的（2026-08-10 買い手指示書 §5A。
    // 売り手が「何に使うのか」を判断できることが最重要。既存公開中の案件には適用されない）
    if (!o.seekingType) missing.push("募集タイプ（何を探していますか）");
    if (!o.usageContext) missing.push("使用目的・販売先");
    return missing;
  }

  /**
   * 【売りたい（GIVE）の公開に要るのは3つだけ】2026-12-01 ユーザー判断。
   *
   * ⚠️⚠️ **2026-12-01 まで、公開には14項目を要求していた。**
   *    下書きはタイトルだけで保存できるのに、「公開する」を押した瞬間に
   *    14項目を突きつけられる。実測：承認会員217社のうち**公開できた売りたいは3件**。
   * ⚠️ 同じ判断は**買い手側で2026-08-12にすでに下してある**（13項目→3項目）。
   *    理由も残っている：「買い手に13項目を書かせると案件が集まらないため。
   *    公開は止めず、掲載者には警告を、提案者には未記載を明示する」。
   *    売り手側だけ適用されていなかったので、同じ考え方に揃える。
   * ⚠️⚠️ **残り11項目は捨てていない。** `recommendedMissingForGive()` に移し、
   *    編集画面で警告を出す（公開は止めない）。買い手には「未記載」と見える。
   */
  if (!o.description) missing.push("この商品・原料について（詳細説明）");
  if (!o.priceType) missing.push("希望価格");
  if (o.priceType === "fixed" && (o.priceAmount == null || !o.priceUnit)) {
    missing.push("価格の金額と単位");
  }
  // ⚠️ 募集期限は必須から外した。ただし**入っているのに過去**は明らかな誤りなので止める
  //    （過ぎた期限のまま公開されると、買い手が問い合わせても無駄になる）。
  if (o.applicationDeadline && o.applicationDeadline.getTime() < Date.now()) {
    missing.push("募集期限（過去の日付です）");
  }
  return missing;
}

/**
 * 「売りたい（GIVE）」で、公開はできるが**書いてあると売れやすい**項目。
 *
 * ⚠️ 公開の必須から外した11項目はここに来る。消したわけではない。
 * ⚠️ 買い手はここが空だと問い合わせを判断できない。だから警告は出す。
 *    ただし**公開は止めない**（止めると、そもそも1件も並ばない）。
 */
export function recommendedMissingForGive(o: PublishCheckInput): string[] {
  if (o.direction !== "GIVE") return [];
  const missing: string[] = [];
  if (!o.featureDiff) missing.push("他の商品との違い・特徴");
  if (!o.usageIdeas) missing.push("おすすめの使い方・売り場");
  if (!o.desiredPartner) missing.push("希望する相手");
  if (!o.applicationDeadline) missing.push("募集期限");

  if (isGoodsCategory(o.category)) {
    if (!o.itemCondition) missing.push("商品・原料の状態");
    if (!o.deliveryMethods?.length) missing.push("受け渡し方法");
    if (!o.area) missing.push("発送元・受渡地域");
  }
  if (isFoodCategory(o.category)) {
    if (o.amountValue == null && !o.amountText) missing.push("提供可能量");
    if (!o.minOrderText) missing.push("最小取引量");
    if (!o.storageType) missing.push("保存状態");
    if (!o.shelfLifeText) missing.push("賞味・取扱期限");
    if (!o.specification) missing.push("品質・規格");
    if (!o.supplyFrequency) missing.push("提供頻度");
  }
  return missing;
}

/**
 * 「探している（WANT）」で、公開はできるが**書いてあると提案しやすい**項目。
 *
 * 公開の必須は「タイトル・募集タイプ・使用目的」の3つだけにしてある（買い手に13項目を
 * 書かせると案件が集まらないため）。ただし提案する側は**クレジットを払って**提案するので、
 * 数量・時期・予算が空だと判断材料が無いまま払うことになる。そこで**公開は止めず、
 * 掲載者には警告を、提案者には未記載を明示する**（2026-08-12）。
 */
export function recommendedMissingForWant(o: {
  direction: string;
  amountValue?: number | null;
  amountText?: string | null;
  timing?: string | null;
  priceType?: string | null;
  applicationDeadline?: Date | null;
  area?: string | null;
  description?: string | null;
}): string[] {
  if (o.direction === "GIVE") return [];
  const missing: string[] = [];
  if (o.amountValue == null && !o.amountText) missing.push("必要数量");
  if (!o.timing) missing.push("希望する納品時期");
  if (!o.priceType) missing.push("予算感（希望価格）");
  if (!o.applicationDeadline) missing.push("募集期限");
  if (!o.area) missing.push("発送先・受取地域");
  if (!o.description) missing.push("詳しい説明");
  return missing;
}
