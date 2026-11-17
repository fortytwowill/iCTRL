import { Typography } from "@mantine/core";
import { LegalDocumentPage } from "@/components/legal/LegalDocumentPage";
import { TERMS_DOCUMENT_TITLE } from "@/lib/legalTerms";

export default function LegalTerms() {
  return (
    <LegalDocumentPage
      title={TERMS_DOCUMENT_TITLE}
      kicker="Legal Document"
      summary="Review the terms governing your use of iCTRL."
      contactLine="For inquiries, open an issue on GitHub."
    >
      <Typography>
        <h2>1. Acceptance of Terms</h2>
        <p>
          By accessing or using iCTRL ("the Software"), you agree to be bound by these Terms and Conditions.
          If you do not agree to these terms, do not use the Software.
        </p>

        <h2>2. License</h2>
        <p>
          iCTRL is released under the MIT License. You are free to use, copy, modify, merge, publish,
          distribute, sublicense, and/or sell copies of the Software, subject to the conditions of the MIT License.
        </p>

        <h2>3. Self-Hosting Responsibility</h2>
        <p>
          iCTRL is designed to be self-hosted. You are solely responsible for the security, maintenance,
          backups, availability, and legal and regulatory compliance of your own deployment, and for any
          data you process with it. Capybara Corporation and the contributors operate nothing on your
          behalf and have no access to, control over, or responsibility for your instance.
        </p>

        <h2>4. Data Privacy</h2>
        <p>
          All data stored in your iCTRL instance remains under your control. The Software does not transmit
          operational data to external servers unless you explicitly configure third-party integrations.
        </p>

        <h2>5. Disclaimer of Warranty</h2>
        <p>
          THE SOFTWARE IS PROVIDED "AS IS" AND "AS AVAILABLE", WITHOUT WARRANTY OR GUARANTEE OF ANY KIND,
          EXPRESS, IMPLIED OR STATUTORY, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
          FITNESS FOR A PARTICULAR PURPOSE, TITLE, ACCURACY AND NONINFRINGEMENT.
        </p>
        <p>
          NOTHING IS GUARANTEED. CAPYBARA CORPORATION AND THE CONTRIBUTORS DO NOT WARRANT THAT THE
          SOFTWARE WILL MEET YOUR REQUIREMENTS, OR THAT ITS OPERATION WILL BE UNINTERRUPTED, TIMELY,
          SECURE, ACCURATE OR ERROR-FREE, OR THAT ANY DEFECT WILL BE CORRECTED. NO ADVICE OR INFORMATION,
          WHETHER ORAL OR WRITTEN, CREATES ANY WARRANTY. YOU USE THE SOFTWARE ENTIRELY AT YOUR OWN RISK.
        </p>

        <h2>6. Limitation of Liability</h2>
        <p>
          TO THE MAXIMUM EXTENT PERMITTED BY APPLICABLE LAW, IN NO EVENT SHALL CAPYBARA CORPORATION, THE
          AUTHORS, THE COPYRIGHT HOLDERS OR ANY CONTRIBUTOR BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
          LIABILITY, WHETHER DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, PUNITIVE OR CONSEQUENTIAL,
          AND WHETHER IN AN ACTION OF CONTRACT, TORT, NEGLIGENCE, STRICT LIABILITY OR OTHERWISE, ARISING
          FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
        </p>
        <p>
          THIS EXCLUSION APPLIES WITHOUT LIMITATION TO LOSS OF DATA, LOSS OF PROFITS, LOSS OF REVENUE,
          LOSS OF GOODWILL, BUSINESS INTERRUPTION, SECURITY BREACH OF YOUR DEPLOYMENT, REGULATORY PENALTY,
          AND THE COST OF SUBSTITUTE GOODS OR SERVICES, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE
          AND EVEN IF A REMEDY FAILS OF ITS ESSENTIAL PURPOSE. YOU AGREE TO INDEMNIFY AND HOLD HARMLESS
          CAPYBARA CORPORATION AND THE CONTRIBUTORS AGAINST ANY CLAIM ARISING FROM YOUR DEPLOYMENT OR
          YOUR USE OF THE SOFTWARE.
        </p>
        <p>
          Some jurisdictions do not allow the exclusion of certain warranties or the limitation of
          liability for certain damages. Where such law applies, the exclusions and limitations above are
          limited to the maximum extent that law permits, and nothing in these terms excludes liability
          that cannot lawfully be excluded.
        </p>

        <h2>7. Contact</h2>
        <p>
          For questions about these terms, please open an issue on the iCTRL GitHub repository.
        </p>
      </Typography>
    </LegalDocumentPage>
  );
}
