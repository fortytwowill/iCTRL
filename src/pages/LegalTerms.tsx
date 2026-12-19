import { Typography } from "@mantine/core";
import { LegalDocumentPage } from "@/components/legal/LegalDocumentPage";
import { useTranslation } from "react-i18next";

export default function LegalTerms() {
  const { t } = useTranslation();
  return (
    <LegalDocumentPage
      title={t("legal.termsTitle")}
      kicker={t("legal.kickerDocument")}
      summary={t("legal.termsSummary")}
      contactLine={t("legal.termsContactLine")}
    >
      <Typography>
        <h2>{t("legal.terms1Title")}</h2>
        <p>{t("legal.terms1Body")}</p>
        <h2>{t("legal.terms2Title")}</h2>
        <p>{t("legal.terms2Body")}</p>
        <h2>{t("legal.terms3Title")}</h2>
        <p>{t("legal.terms3Body")}</p>
        <h2>{t("legal.terms4Title")}</h2>
        <p>{t("legal.terms4Body")}</p>
        <h2>{t("legal.terms5Title")}</h2>
        <p>{t("legal.terms5Body1")}</p>
        <p>{t("legal.terms5Body2")}</p>
        <h2>{t("legal.terms6Title")}</h2>
        <p>{t("legal.terms6Body1")}</p>
        <p>
          {t("legal.terms6Body2")} {t("legal.terms6Body2b")}
        </p>
        <p>{t("legal.terms6Body3")}</p>
        <h2>{t("legal.terms7Title")}</h2>
        <p>{t("legal.terms7Body")}</p>
      </Typography>
    </LegalDocumentPage>
  );
}
