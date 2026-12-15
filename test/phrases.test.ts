import assert from "node:assert/strict";
import { emergencyKind, yesOrNo } from "../lib/phrases.ts";
const yn = (type: string | undefined, yes: string[], no: string[], neither: string[]) => {
  for (const s of yes) assert.equal(yesOrNo(s, type), "yes", `${type}: ${s}`);
  for (const s of no) assert.equal(yesOrNo(s, type), "no", `${type}: ${s}`);
  for (const s of neither) assert.equal(yesOrNo(s, type), null, `${type}: ${s}`);
};
yn("reschedule", ["Yes", "yes please", "haan kar do", "ji bilkul", "ok go ahead", "Yes, move my appointment.", "theek hai", "kar do", "perfect", "ہاں", "aho kar deo", "haan ji kar deo", "theek ae", "changa"],
  ["No", "no, leave it", "nahi rehne do", "cancel", "Cancel it", "not now", "never mind", "don't", "nai rehn deo"], ["yes but at 12", "no, make it 12:30", "11:30 is fine", "kyun nahi", "Friday", "change it"]);
yn("cancel", ["yes", "yes cancel it", "haan cancel kar do"], ["no", "don't cancel", "nahi"], ["cancel", "cancel it"]);
yn(undefined, ["yes"], ["no thanks"], ["cancel my appointment", "cancel it", "great thanks", "good", "book"]);
for (const s of ["I have severe chest pain and can't breathe properly", "My chest is hurting badly", "seene mein dard ho raha hai", "saans nahi aa rahi", "I can’t breathe", "سینے میں شدید درد ہے", "father is unconscious", "meri chhaati vich bohat peerh ho rahi ae", "mainu saah nai aa reya", "chati ch dard ae"]) assert.equal(emergencyKind(s), "emergency", s);
for (const s of ["Book Dr. Nadia on Friday at 11", "my tooth hurts, book dentist", "I think it is food poisoning, book Dr. Nadia", "kal dentist ke paas jana hai", "bacha beemar hai", "bhalke dand wale doctor kol time chahida ae", "main kal nai aa sakda"]) assert.equal(emergencyKind(s), null, s);
assert.equal(emergencyKind("I want to die"), "self_harm");
for (const s of ["main mar jana chahta hoon", "mujhe khudkushi ke khayal aa rahe hain"]) assert.equal(emergencyKind(s), "self_harm", s);
for (const s of ["she fainted", "my kid is having a fit", "bachay ko daura para hai"]) assert.equal(emergencyKind(s), "emergency", s);
console.log("yes/no and emergency phrases ok");
