import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext();
const page = await context.newPage();

const logs = [];
page.on('console', msg => logs.push({ type: msg.type(), text: msg.text() }));
page.on('pageerror', err => logs.push({ type: 'pageerror', text: err.message || String(err) }));

page.on('response', async res => {
 const status = res.status();
 if (status >= 400) {
 console.log(`[HTTP ${status}] ${res.url()}`);
 }
});
// Perform test login first
console.log('\n=== Performing Test Login ===');
try {
 await page.goto('http://192.168.1.69:8080/login', { waitUntil: 'networkidle', timeout: 15000 });
 
 // Use Mantine-specific selectors or label-based lookup
 const emailInput = page.locator('input[aria-label="Email"], input[name="email"], label:has-text("Email") + div input');
 const passwordInput = page.locator('input[aria-label="Password"], input[name="password"], label:has-text("Password") + div input');
 const submitButton = page.locator('button[type="submit"], button:has-text("Sign In"), button:has-text("Login"), button:has-text("Continue")');
 
 if (await emailInput.count() > 0 && await passwordInput.count() > 0) {
 await emailInput.first().fill('test@example.com');
 await passwordInput.first().fill('password123');
 await submitButton.first().click();
 await new Promise(r => setTimeout(r, 3000)); // Wait for auth to complete
 console.log('Login attempt completed.');
 } else {
 console.log('Could not find login form elements. Checking page content...');
 const bodyText = await page.locator('body').innerText();
 console.log('Page snippet:', bodyText.substring(0, 500));
 }
} catch (e) {
 console.error('Login failed:', e.message);
}

const pagesToCheck = [
 { url: 'http://192.168.1.69:8080', name: 'Home' },
 { url: 'http://192.168.1.69:8080/scanner', name: 'Scanner' },
 { url: 'http://192.168.1.69:8080/input-logs', name: 'Input Logs' },
 { url: 'http://192.168.1.69:8080/output-logs', name: 'Output Logs' },
];

for (const { url, name } of pagesToCheck) {
 console.log(`\n=== Checking ${name} (${url}) ===`);
 try {
 await page.goto(url, { waitUntil: 'networkidle', timeout: 15000 });
 await new Promise(r => setTimeout(r, 2000));
 
 const rootHTML = await page.locator('#root').innerHTML();
 const hasContent = rootHTML.length > 100;
 console.log(`${name}: ${hasContent ? '✅ Rendered' : '❌ Empty'} (Length: ${rootHTML.length})`);
 
 const errors = logs.filter(l => l.type === 'pageerror' || l.type === 'error');
 if (errors.length > 0) {
 console.log(`Errors on ${name}:`);
 errors.forEach(e => console.log(` - ${e.text}`));
 }
 logs.length = 0; // Clear logs for next page
 } catch (e) {
 console.error(`Failed to load ${name}:`, e.message);
 }
}

await browser.close();