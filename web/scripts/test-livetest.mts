/**
 * Checks what the Live Test accepts as a reply, against small fake chat pages (no network).
 *
 *   npx tsx scripts/test-livetest.mts
 */
import { chromium } from "playwright";
import { hasAnswer, newChallenge, runAiChat } from "../src/lib/utility/livetest/ai-chat";

const CHAT = (onSend: string, extra = "") => `<!doctype html><meta charset=utf-8><title>Chat</title><body><h1>Ask our AI</h1><div id=log></div>${extra}
<textarea id=t placeholder="Message the AI" style="width:500px;height:60px"></textarea><script>
const t=document.getElementById('t'),log=document.getElementById('log');
const add=(s,ms=800)=>setTimeout(()=>{const p=document.createElement('p');p.textContent=s;log.append(p)},ms);
t.addEventListener('keydown',e=>{if(e.key!=='Enter')return;e.preventDefault();const q=t.value;t.value='';const n=q.match(/(\\d+) \\+ (\\d+)/);const sum=n?+n[1]+ +n[2]:0;add(q,50);${onSend}})</script>`;

const CASES: [name: string, html: string, reason: string][] = [
  ["a correct reply", CHAT("add('The result is '+sum+'.')"), "response_received"],
  ["a reply that is only the number", CHAT("add(String(sum))"), "response_received"],
  ["a notice first, the answer 12s later", CHAT("add('Searching the web for you…');add('That makes '+sum+', have a nice day!',12000)"), "response_received"],
  ["a consent dialog", CHAT("add(\"We don't track you. By clicking 'Continue' you agree to our Privacy Policy and Terms of Service.\")"), "consent_required"],
  ["only the prompt repeated, as message and title", CHAT("add('New conversation: '+q,900)"), "no_response"],
  ["a canned text that answers nothing", CHAT("add('Thank you for your message! Our token launches soon.')"), "unconfirmed_response"],
  ["a wrong answer", CHAT("add('The result is '+(sum+1)+'.')"), "unconfirmed_response"],
  ["the answer inside a longer number", CHAT("add('Total users so far: 9'+sum+' people')"), "unconfirmed_response"],
  ["a sign-in request", CHAT("add('Please sign in to continue chatting with us')"), "login_required"],
  ["an error message", CHAT("add('Something went wrong, please try again later')"), "error_response"],
];

let fails = 0;
const check = (name: string, ok: boolean, extra = "") => {
  console.log(ok ? "PASS" : "FAIL", name, ok ? "" : extra);
  if (!ok) fails++;
};

for (let i = 0; i < 20_000; i++) {
  const c = newChallenge();
  if (hasAnswer(c.prompt, c.answer) || c.prompt.replace(/\D/g, "").includes(c.answer)) check("the answer is never in the prompt", false, c.prompt);
}
check("the answer is never in the prompt", true);

const browser = await chromium.launch();
await Promise.all(
  CASES.map(async ([name, html, reason]) => {
    const page = await (await browser.newContext()).newPage();
    await page.route("**/*", (r) => r.fulfill({ contentType: "text/html", body: html }));
    const state = { limitReached: false, offsiteNavigation: null, proxy: null } as never;
    const o = await runAiChat(page, state, "https://chat.example.com/", () => {});
    check(`${name} → ${reason}`, o.reason === reason, `got ${o.reason}: ${o.summary} | ${o.response}`);
  }),
);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASSED");
process.exit(fails ? 1 : 0);
