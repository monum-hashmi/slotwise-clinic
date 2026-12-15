// Checks that must not depend on the AI: emergencies, and a typed yes or no.
const EMERGENCY = [
  /chest.{0,20}(pain|pressure|tight|hurt)/, /pain in (my |the )?chest/, /(can ?not|can'?t|cant|unable to|struggling to|hard to).{0,15} breath/, /(difficulty|trouble|problem) (in )?breathing/,
  /heart attack/, /\bstroke\b/, /unconscious|passed out|not waking/, /(severe|heavy|too much|won'?t stop|lot of) (blood|bleeding)|bleeding (heavily|a lot|won'?t stop)/, /seizure|convulsion|fainted|\bhaving a fit\b|(mirgi|jhatk|daura) (para|pad|aa)/, /overdose|(?<!food )poison/,
  /se+n[aeiy]+ (me|mein|main|mai|mn)\b.*dard/, /sa+ns\b.*(nahi|nahin|nhi|ruk|mushkil|phool|band)/, /behosh/, /dil ka (dora|daura)/, /kho+n (nahi|bohat|bahut|bht)/,
  // Punjabi
  /\bchh?a+th?i\b.*(dard|pee?rh?|pid)/, /\bsaa?h\b.*(nahi|nahin|nai|ni|nhi|ruk|aukha|okha)/, /(چھاتی|سینے).*(درد|پیڑ)/, /ساہ.*(نئیں|نہیں|رک|اوکھا)/,
  /سینے میں.*درد/, /سانس.*(نہیں|رک|مشکل)/, /بے ?ہوش/, /دل کا دورہ/,
];
const SELF_HARM = [/suicid/, /kill myself/, /end my life/, /want to die/, /hurt myself/, /khud ?kushi/, /mar ?(na|jana) chaht/, /jeena nahi chaht/, /خودکشی/];
const norm = (s: string) => s.toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, " ").trim();
export function emergencyKind(s: string): "self_harm" | "emergency" | null {
  const t = norm(s);
  return SELF_HARM.some((r) => r.test(t)) ? "self_harm" : EMERGENCY.some((r) => r.test(t)) ? "emergency" : null;
}

const set = (s: string) => new Set(s.split(" "));
const YES = set("yes yeah yep yup y ok okay sure confirm confirmed haan han haa haanji hanji ji jee bilkul zaroor theek thik aho ahoji changa آہو ہاں جی ٹھیک");
// These mean yes only as an answer to a card that is on screen: "do it", "kar do", "perfect".
const SOFT_YES = set("do kar kr kardo krdo karo fine good great perfect works sahi دیں");
const NO = set("no nope nah not never n dont don't leave nahi nahin nhi nai mat rehne rehnay rehn stop نہیں نئیں مت");
const FILLER = set("please pls plz it that this thanks thank you go ahead so with the book move den dein karden hai hain mind now all shukria shukriya is sounds for me ae aa deo dyo dao ہے کر دو دیو");
const WITH_YES = set("my appointment reschedule"); // allowed after a clear yes: "yes move my appointment"
/**
 * Only clear, short answers count. "yes but at 12" returns null and goes to the AI as a new request.
 * cardType is the type of the card on screen, if there is one.
 */
export function yesOrNo(s: string, cardType?: string): "yes" | "no" | null {
  const words = norm(s).match(/[\p{L}\p{M}\p{N}']+/gu) ?? [];
  const yes = words.some((w) => YES.has(w));
  // "Cancel" closes a booking card. On a "cancel your appointment?" card it is unclear, and with no card it is a new request.
  const cancelIsNo = !!cardType && cardType !== "cancel";
  const known = (w: string) => YES.has(w) || SOFT_YES.has(w) || NO.has(w) || FILLER.has(w) || (yes && WITH_YES.has(w)) || (w === "cancel" && (cancelIsNo || yes || words.some((x) => NO.has(x))));
  if (!words.length || !words.every(known)) return null;
  if (words.some((w) => NO.has(w) || (w === "cancel" && cancelIsNo))) return "no";
  return yes || (cardType && words.some((w) => SOFT_YES.has(w))) ? "yes" : null;
}
export const looksUrdu = (s: string) => /[؀-ۿ]/.test(s) || /\b(haan|han|ji|jee|nahi|nahin|nhi|kar|karo|kardo|mujhe|mera|meri|hai|hoon|chahiye|baje|parson|aaj|mein|theek|rehne|aho|mainu|vich|bhalke|chahida|chahidi|deo|saah|vaje)\b/i.test(s);
