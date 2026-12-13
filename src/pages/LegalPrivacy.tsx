import { LegalDocumentPage } from "@/components/legal/LegalDocumentPage";
import { PrivacyContent } from "@/components/legal/PrivacyContent";
import { useTranslation } from "react-i18next";

export default function LegalPrivacy() {
  const { t } = useTranslation();
  return (
    <LegalDocumentPage
      title={t("legal.privacyTitle")}
      kicker={t("legal.kickerPolicy")}
      summary={t("legal.privacySummary")}
      contactLine={t("legal.privacyContactLine", { email: "contact@capyco.ca" })}
    >
      <PrivacyContent />
    </LegalDocumentPage>
  );
}
