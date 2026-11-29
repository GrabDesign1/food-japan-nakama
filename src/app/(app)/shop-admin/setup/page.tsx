// 出店申請。2026-11-29。
// 第一原則：**動いた時にだけ手数料を頂戴する**。出店は無料・月額なし。
import { redirect } from "next/navigation";
import Link from "next/link";
import { getSessionUser } from "@/lib/auth";
import { getOrCreateMemberForUser } from "@/lib/member";
import { getMyShop } from "@/lib/shop";
import { eyebrowCls, h1Cls } from "@/lib/ui";
import { ShopSetupForm } from "../_components/ShopSetupForm";

export const metadata = { title: "出店の申請" };

export default async function ShopSetupPage() {
  const su = await getSessionUser();
  if (!su) redirect("/login");
  const me = await getOrCreateMemberForUser(su);
  const shop = await getMyShop(me.id);

  return (
    <div className="mx-auto max-w-[760px] px-5 py-8">
      <p className={`${eyebrowCls} text-center`}>NAKAMA ストア</p>
      <h1 className={`${h1Cls} mt-1 mb-8 text-center`}>出店の申請</h1>

      <div>
        <ShopSetupForm
          initial={{
            name: shop?.name ?? "",
            slug: shop?.slug ?? "",
            description: shop?.description ?? "",
            sellCategories: shop?.sellCategories ?? [],
            businessStatus: shop?.businessStatus ?? "",
            annualRevenue: shop?.annualRevenue ?? "",
            legalName: shop?.legalName ?? "",
            legalManager: shop?.legalManager ?? "",
            legalPostalCode: shop?.legalPostalCode ?? "",
            legalAddress: shop?.legalAddress ?? "",
            legalPhone: shop?.legalPhone ?? "",
            legalEmail: shop?.legalEmail ?? "",
            legalReturnPolicy: shop?.legalReturnPolicy ?? "",
            liquorLicenseNo: shop?.liquorLicenseNo ?? "",
            corporateNumber: shop?.corporateNumber ?? "",
            deliveryDateEnabled: shop?.deliveryDateEnabled ?? true,
            deliveryTimeSlots: shop?.deliveryTimeSlots ?? [],
            acceptKonbini: shop?.acceptKonbini ?? false,
            acceptBankTransfer: shop?.acceptBankTransfer ?? false,
          }}
          suggest={{
            name: me.name ?? "",
            contactName: me.contactName ?? "",
            postalCode: me.postalCode ?? "",
            address: [me.prefecture, me.city, me.address].filter(Boolean).join(""),
          }}
        />
      </div>

      <p className="mt-8 text-[13px]">
        <Link href="/shop-admin" className="underline hover:text-[var(--ink-2)]">
          お店の管理に戻る
        </Link>
      </p>
    </div>
  );
}
