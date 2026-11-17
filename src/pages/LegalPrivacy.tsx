import { LegalDocumentPage } from "@/components/legal/LegalDocumentPage";
import { PrivacyContent } from "@/components/legal/PrivacyContent";

export default function LegalPrivacy() {
  return (
    <LegalDocumentPage
      title="Privacy Policy"
      kicker="Legal Policy"
      summary="Review the current Privacy Policy for iCTRL."
      contactLine="For inquiries, contact contact@capyco.ca."
    >
      <PrivacyContent />
    </LegalDocumentPage>
  );
}
