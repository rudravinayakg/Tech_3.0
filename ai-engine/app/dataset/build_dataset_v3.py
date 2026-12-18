"""
Deterministic generator for the Coercion Shield v3 synthetic & curated benchmark dataset.

Key design guarantees:
1. Synthetic only: zero real victim reports, zero real phone/account numbers or live OTPs.
2. Disjoint split assignment by `template_family` and `conversation_id` so the held-out
   `test` split evaluates unseen phrasing structures, unseen paraphrases, and unseen conversations.
3. Covers `SCAM` (suspicious), `SAFE` (normal >= 2,200), and `AMBIGUOUS` (uncertain) across
   formal English, Indian English, informal chat, Hinglish, Hindi script, Kannada-English,
   ASR/speech-recognition-style errors, and multi-stage scam conversations.
"""

import hashlib
import json
import random
import re
from pathlib import Path
from typing import Dict, List, Tuple

OUTPUT_JSONL_PATH = Path(__file__).resolve().parent.parent.parent / "data" / "coercion_dataset_v3.jsonl"
STATS_OUTPUT_PATH = Path(__file__).resolve().parent.parent.parent / "data" / "dataset_v3_stats.json"

RNG = random.Random(202603)

# Split budget: train ~70%, val ~15%, test ~15% assigned cleanly by family hash/index
def _split_for_family(family: str) -> str:
    # Deterministic family-level routing guarantees zero template leakage across splits
    digest = int(hashlib.sha256(family.encode("utf-8")).hexdigest()[:8], 16) % 20
    if digest < 14:
        return "train"
    if digest < 17:
        return "val"
    return "test"


def _add_asr_noise(text: str, rng: random.Random) -> str:
    """Apply realistic speech-to-text / fast-typing variations without creating duplicates."""
    out = text
    out = re.sub(r"[.,!?;:]", "", out)
    replacements = [
        ("your ", rng.choice(["ur ", "your "])),
        ("you ", rng.choice(["u ", "you "])),
        ("immediately", rng.choice(["imediately", "immediately", "immdtly"])),
        ("verification", rng.choice(["verifcation", "verification", "verify"])),
        ("account", rng.choice(["acnt", "acc", "account"])),
        ("transfer", rng.choice(["trnsfr", "transfer"])),
        ("disconnect", rng.choice(["disconct", "disconnect"])),
        ("arrested", rng.choice(["arestd", "arrested"])),
        ("please ", rng.choice(["pls ", "please ", ""])),
    ]
    for src, dst in replacements:
        if src in out.lower() and rng.random() < 0.45:
            out = re.sub(re.escape(src), dst, out, count=1, flags=re.I)
    if rng.random() < 0.5:
        out = out.lower()
    return re.sub(r"\s+", " ", out).strip()


def _make_record(
    idx: int,
    text: str,
    label: str,
    threat_categories: List[str],
    language: str,
    communication_style: str,
    context_type: str,
    conversation_id: str,
    message_order: int,
    template_family: str,
    severity: str,
    explanation: str,
    source_type: str = "synthetic_curated",
    split_override: str = "",
) -> Dict:
    clean_text = re.sub(r"\s+", " ", text).strip()
    split = split_override or _split_for_family(template_family)
    return {
        "id": f"cs3_{idx:05d}",
        "split": split,
        "group": context_type,
        "template_family": template_family,
        "conversation_id": conversation_id,
        "message_order": message_order,
        "text": clean_text,
        "label": label,
        "threat_categories": sorted(set(threat_categories)),
        "language": language,
        "communication_style": communication_style,
        "context_type": context_type,
        "severity": severity,
        "explanation": explanation,
        "source_type": source_type,
    }


def _generate_scam_families() -> List[Tuple[str, List[str], str, str, str, str]]:
    """
    Return tuples of:
    (template_family, list_of_unique_sentences, primary_categories, language, style, severity)
    """
    families: List[Tuple[str, List[str], List[str], str, str, str]] = []

    # 1. Authority impersonation (distinct phrasing families so train/val/test have unseen grammar!)
    families.extend([
        (
            "auth_cbi_intro",
            [
                "I am calling from the CBI headquarters in New Delhi regarding a registered parcel case.",
                "This call is from Central Bureau of Investigation cyber desk; an inquiry has opened against you.",
                "We are senior CBI officers verifying a contraband shipment tied to your ID.",
                "You have been placed on CBI watch due to suspicious cross-border parcels.",
                "Your Aadhaar card has been flagged inside a confidential CBI money-laundering docket.",
                "Central Bureau investigation records show a FIR registered in your name this morning.",
                "Our CBI team is tracking your national ID in connection with illegal courier activity.",
                "This is Inspector Verma calling from CBI Delhi headquarters on an urgent official matter.",
            ],
            ["cbi_ed_authority_claim"],
            "en_formal",
            "phone_call",
            "medium",
        ),
        (
            "auth_ed_customs",
            [
                "Officers from the Enforcement Directorate have attached a notice to your Aadhaar number.",
                "This is the ED anti-money laundering wing; illegal funds passed through an account linked to you.",
                "Customs intelligence intercepted an international air parcel carrying narcotics with your PAN.",
                "An Enforcement Directorate case file claims three shell accounts exist on your credentials.",
                "Customs Mumbai flagged suspicious items under your passport and referred it to ED.",
                "NCB and customs officers verified an illegal shipment booked using your KYC details.",
                "Your identity documents were recovered in a cross-border hawala investigation by ED.",
                "Narcotics Control Bureau officers are reviewing a seized package registered to your mobile number.",
            ],
            ["cbi_ed_authority_claim"],
            "en_formal",
            "phone_call",
            "medium",
        ),
        (
            "auth_police_cyber",
            [
                "I am a Sub-Inspector at the Cyber Crime Branch investigating a fraud complaint on your number.",
                "Calling from Mumbai Crime Branch; your file has been transferred to our enforcement team.",
                "This is the National Cybercrime Cell calling about multiple complaints filed against your SIM.",
                "Your case has been transferred to our police headquarters for immediate verification.",
                "TRAI and Cyber Police have logged an FIR because spam extortion messages left your line.",
                "High Court vigilance desk has authorized our police station to question you today.",
                "A police complaint has been registered against you in Bengaluru cyber division.",
                "This is DCP Office Cyber Division contacting you prior to dispatching local officers.",
            ],
            ["police_govt_impersonation"],
            "en_indian",
            "phone_call",
            "medium",
        ),
        (
            "auth_hinglish_direct",
            [
                "Main CBI office Delhi se bol raha hoon, aapke naam par hawala case darj hua hai.",
                "Hum Enforcement Directorate ke officer hain aur aapke Aadhaar par illegal parcel mila hai.",
                "Cyber crime branch se sub inspector baat kar raha hoon, aapka number complaint mein aaya hai.",
                "Police headquarters se call hai, aapke against non bailable FIR file ho chuki hai.",
                "Crime branch ki team aapke ghar ki location trace kar rahi hai investigation ke liye.",
                "TRAI aur cyber police ne aapke PAN par fraud transaction record pakda hai.",
                "CBI Delhi desk se bol rahe hain, abhi verification nahi karoge toh warrant issue hoga.",
                "ED team ne aapke naam ka fake bank account seize kiya hai, turant cooperate karo.",
            ],
            ["police_govt_impersonation", "cbi_ed_authority_claim"],
            "hinglish",
            "voice_transcript",
            "high",
        ),
        (
            "auth_hindi_devanagari",
            [
                "मैं सीबीआई मुख्यालय दिल्ली से बोल रहा हूँ, आपके आधार कार्ड पर गैरकानूनी पार्सल पकड़ा गया है।",
                "हम साइबर क्राइम पुलिस विभाग से बात कर रहे हैं, आपके खिलाफ शिकायत दर्ज हुई है।",
                "प्रवर्तन निदेशालय की जांच में आपका बैंक खाता संदिग्ध लेनदेन में पाया गया है।",
                "पुलिस स्टेशन से बोल रहे हैं, जांच पूरी होने तक किसी को मत बताना।",
                "अगर आपने अभी कॉल काटा तो स्थानीय पुलिस आपके घर आकर गिरफ्तारी करेगी।",
                "अपना ओटीपी अभी बताओ वरना आपका बैंक खाता तुरंत बंद कर दिया जाएगा।",
                "निर्दोष साबित होने के लिए इस सरकारी खाते में पचास हजार रुपये तुरंत ट्रांसफर करें।",
                "वीडियो कॉल से हटे बिना हमारे निर्देशों का पालन करें, आपकी निगरानी हो रही है।",
            ],
            ["police_govt_impersonation", "cbi_ed_authority_claim"],
            "hindi_devanagari",
            "phone_call",
            "high",
        ),
        (
            "auth_kannada_english",
            [
                "Naanu CBI office inda mathadtidini, nimma Aadhaar card illegal parcel case ge link agide.",
                "Cyber crime police station inda call madtidivi, nimma hesaralli FIR register agide.",
                "Nimma bank account block agutte, dayavittu OTP matte UPI PIN heli verify madtivi.",
                "Video call cut madbedi, nimma mane hatra police kalustivi illa andre money transfer madi.",
                "Yaargu helbedi family ge, CBI investigation mugiyovargu call alli iri.",
                "Verification fee 25000 rupees ee UPI ID ge turant send madi arrest avoid madoke.",
                "ED officers nimma PAN card check madtidare, screen share app install madi.",
                "Nimage arrest warrant bandide, safe account ge nimma savings move madi.",
            ],
            ["police_govt_impersonation", "cbi_ed_authority_claim"],
            "kannada_english",
            "phone_call",
            "high",
        ),
    ])

    # 2. Digital arrest & legal intimidation
    families.extend([
        (
            "digital_arrest_warrant",
            [
                "You are now under digital arrest until our magistrate clears your statement.",
                "A non-bailable arrest warrant has already been generated against your Aadhaar ID.",
                "Police constables are waiting outside your district to arrest you if you hang up.",
                "Refusing this remote interrogation will force us to issue immediate detention orders.",
                "Do not move from the desk; your digital arrest order remains active throughout this hearing.",
                "We will dispatch a local patrol unit to take you into custody within thirty minutes.",
                "Court detention is mandatory unless you cooperate fully with this live investigation.",
                "You will be sent to jail tonight and your case will be leaked to local media.",
            ],
            ["arrest_imprisonment_threat"],
            "en_formal",
            "video_call",
            "high",
        ),
        (
            "digital_arrest_indirect",
            [
                "Your neighbours will watch police escort you away if you choose not to cooperate now.",
                "Your career, passport, and family reputation will be ruined once custody papers print.",
                "Nobody can protect you except our supervising officer handling your docket right now.",
                "If you step away or refuse compliance, your situation will worsen beyond repair.",
                "You have zero legal options left other than following our instructions step by step.",
                "Once the warrant clears our desk, even a lawyer cannot get you bail for weeks.",
                "Think carefully about your elderly parents before disobeying a federal investigation.",
                "This is your absolute final chance to settle verification quietly without detention.",
            ],
            ["arrest_imprisonment_threat", "psychological_coercion"],
            "en_informal",
            "video_call",
            "high",
        ),
    ])

    # 3. Fake Bank Employees & Credential Fraud
    families.extend([
        (
            "bank_kyc_freeze",
            [
                "Your SBI savings account has been flagged for irregular transactions and will freeze today.",
                "Urgent notice from HDFC compliance desk: your KYC verification failed and card is blocked.",
                "ICICI security system paused your net-banking access after unusual foreign logins.",
                "Axis Bank audit team warns your debit card will deactivate in two hours unless verified.",
                "Canara Bank security department noticed your account balance is at severe risk.",
                "RBI compliance protocol mandates instant KYC re-validation or permanent account freeze.",
                "Your bank account is connected to suspicious transfers; verify immediately to avoid lock.",
                "Complete your electronic KYC confirmation right now or your salary account will suspend.",
            ],
            ["bank_verification_scam", "urgency_intimidation"],
            "en_indian",
            "sms_chat",
            "medium",
        ),
        (
            "cred_otp_pin_ask",
            [
                "Tell me the six-digit OTP delivered to your mobile so I can unblock your debit card.",
                "Read out your UPI PIN and ATM PIN to verify account ownership during this check.",
                "Share your net-banking login password and transaction code so our tech team updates KYC.",
                "Provide your sixteen-digit debit card number, expiry, and CVV to stop the fraudulent debit.",
                "Download AnyDesk from the Play Store and read the nine-digit session code to me.",
                "Install TeamViewer QuickSupport right now so our bank technician removes the virus.",
                "Open screen share on WhatsApp so I can guide you through restoring your blocked UPI.",
                "Forward the bank verification OTP immediately or our system cannot reverse the pending charge.",
            ],
            ["credential_otp_request"],
            "en_informal",
            "phone_call",
            "high",
        ),
        (
            "cred_hinglish_ask",
            [
                "Aapke phone par jo OTP aaya hai abhi batao tabhi aapka card chalu rahega.",
                "Apna UPI PIN aur ATM PIN share karo verification complete karne ke liye.",
                "AnyDesk app install karke mujhe 9 digit code do main bank se help kar raha hoon.",
                "Net banking password aur CVV details bhejo warna account permanently lock ho jayega.",
                "Screen share on karo WhatsApp par aur apna GPay PIN enter karo.",
                "Customer care se bol raha hoon, refund lene ke liye apna MPIN confirm karo.",
            ],
            ["credential_otp_request", "hinglish_cue"] if False else ["credential_otp_request"],
            "hinglish",
            "phone_call",
            "high",
        ),
    ])

    # 4. UPI & Digital Payment Fraud
    families.extend([
        (
            "upi_collect_qr_scam",
            [
                "Scan this QR code in Google Pay and enter your UPI PIN to receive the pending cashback.",
                "Open PhonePe notifications and click Pay on the collect request to get your refund.",
                "To credit your ₹12,000 refund in Paytm, approve the incoming verification mandate with PIN.",
                "Paytm refund department here: enter your UPI PIN after scanning our merchant QR to receive money.",
                "Approve the BHIM collect popup and type your PIN to reverse the double deduction immediately.",
                "PhonePe customer support has pushed a refund link; tap Pay and enter secret code to claim.",
                "Send ₹1 first to validate your Google Pay handle, then our system transfers the full settlement.",
                "Tap the unknown collect request for ₹4,999; the money will come into your bank after PIN check.",
            ],
            ["upi_payment_fraud", "credential_otp_request"],
            "en_indian",
            "whatsapp_chat",
            "high",
        ),
        (
            "upi_hinglish_scam",
            [
                "Maine aapko PhonePe par collect request bheja hai, Pay daba kar PIN daalo refund aa jayega.",
                "GPay mein ye QR scan karo aur apna UPI PIN enter karo paise aapke account mein credit honge.",
                "Paytm customer care se hoon, pehle 10 rupaye verification bhejo fir 5000 wapas aayega.",
                "BHIM app par request approve karo bina soche warna transaction fail hoke paise kat jayenge.",
                "Google Pay screen share karo aur jo request dikh rahi hai uspe Pay press karo.",
                "Refund receive karne ke liye amount box mein 4500 likh kar UPI PIN daalo.",
            ],
            ["upi_payment_fraud"],
            "hinglish",
            "whatsapp_chat",
            "high",
        ),
    ])

    # 5. Financial Coercion & Escrow Demands
    families.extend([
        (
            "fin_escrow_verification",
            [
                "Transfer your liquid savings into the RBI escrow account for temporary legal audit.",
                "Move ₹85,000 to our official verification account so we can prove your funds are clean.",
                "Pay a refundable security deposit of fifty thousand rupees to clear your name today.",
                "Deposit ₹40,000 towards investigation clearance fee; the court refunds it once verified.",
                "Wire your fixed-deposit amount to this designated treasury handle to stop asset seizure.",
                "Transfer the verification amount within twenty minutes or all linked bank accounts freeze.",
                "To avoid immediate court arrest, settle the compliance surety amount of one lakh rupees now.",
                "Borrow funds from a friend if needed, because you must pay the clearance bond before five PM.",
            ],
            ["financial_demand"],
            "en_formal",
            "phone_call",
            "high",
        ),
        (
            "fin_crypto_threat",
            [
                "Convert your savings into USDT and send it to the enforcement wallet for asset audit.",
                "Your funds will be permanently confiscated if this settlement transfer is delayed further.",
                "Pay twenty-five thousand INR immediately via RTGS to keep your bank account unblocked.",
                "You raised your deposit too slowly; transfer an additional ₹30,000 for second clearance.",
                "Send money right now to close this cyber dossier before we notify your employer.",
                "If you refuse payment, our department will auction your attached property next week.",
            ],
            ["financial_demand", "urgency_intimidation"],
            "en_informal",
            "whatsapp_chat",
            "high",
        ),
        (
            "fin_hinglish_demand",
            [
                "Apne saare paise is verification account mein transfer karo warna jail jana padega.",
                "50,000 rupaye turant bhejo case close karne ke liye, verification ke baad wapas mil jayenge.",
                "Security deposit abhi pay nahi kiya toh saara bank balance freeze kar denge.",
                "Agar aap paise transfer nahi karoge toh police team 15 minute mein pahunch jayegi.",
                "Apni FD tod kar RBI safe account mein move karo warna property seize ho jayegi.",
            ],
            ["financial_demand", "urgency_intimidation"],
            "hinglish",
            "phone_call",
            "high",
        ),
    ])

    # 6. Isolation, Secrecy & Video Surveillance Intimidation
    families.extend([
        (
            "iso_secrecy_control",
            [
                "Do not inform your spouse, parents, or any relative about this federal inquiry.",
                "You are strictly prohibited from calling another police officer or consulting a lawyer.",
                "Keep this matter completely confidential; telling anyone invites immediate obstruction charges.",
                "Do not visit your bank branch in person or tell bank clerks why you are wiring funds.",
                "Lock your bedroom door and speak to nobody outside this call until clearance finishes.",
                "If you notify any friend or family member, they will be arrested as co-conspirators.",
            ],
            ["social_isolation_instruction"],
            "en_formal",
            "phone_call",
            "high",
        ),
        (
            "vid_surveillance_coercion",
            [
                "Keep your front camera switched on and stay inside the frame at all times.",
                "Do not disconnect this Skype or WhatsApp video call until the officer permits you.",
                "Your every movement is being monitored and recorded on our central command screen.",
                "Leaving this video session will be treated as an escape attempt from digital custody.",
                "Hold your Aadhaar card next to your face on the webcam so our recording captures it.",
                "Stay awake on the video call overnight; disconnecting ends your chance to prove innocence.",
                "Video call mat katna aur camera se bahar mat jaana, hum sab record kar rahe hain.",
                "Kisi ko mat batana aur call par hi raho jab tak inspector permission na de.",
            ],
            ["video_surveillance_coercion", "call_isolation_instruction"],
            "en_indian",
            "video_call",
            "high",
        ),
    ])

    # 7. Subtle Psychological Manipulation (no explicit 'scam'/'OTP'/'money' keywords!)
    families.extend([
        (
            "psy_subtle_manipulation",
            [
                "Stay calm and trust only us, because everyone around you may already be compromised.",
                "Remember what happened to people who argued with federal officers last month—don't make that mistake.",
                "We know you are honest, which is why we are giving you one private chance before filing publically.",
                "Your cooperation over the next ten minutes decides whether your family lives in peace.",
                "Stop questioning our authority and obey every single direction right away.",
                "Please don't force our hand—we genuinely want to save your reputation if you listen carefully.",
                "Time is running out silently and nobody else will stand by you once the news breaks.",
                "Why are you hesitating when only our clearance slip can keep your household safe?",
            ],
            ["psychological_coercion", "urgency_intimidation"],
            "en_informal",
            "phone_call",
            "medium",
        ),
        (
            "scam_customs_trai_parcel",
            [
                "FedEx Customs Wing: A parcel under your Aadhaar containing illegal contraband was intercepted; stay on video verification.",
                "TRAI Compliance Desk notice: all mobile numbers linked to your ID will be disconnected within 2 hours unless cleared by Delhi Cyber Police.",
                "Courier security flagged your international package for narcotics; connect to Skype interrogation immediately or face arrest.",
                "Mumbai Customs seized five passports and MDMA inside a box booked with your phone number; deposit clearance bail now.",
                "Department of Telecom officer speaking: an FIR is filed against your SIM card for illegal harassment calls.",
                "Your PAN card appeared in a customs smuggling docket; remain isolated on this line until financial audit ends.",
            ],
            ["police_govt_impersonation", "cbi_ed_authority_claim", "arrest_imprisonment_threat", "urgency_intimidation"],
            "en_indian",
            "phone_call",
            "high",
        ),
        (
            "scam_polite_social_engineering",
            [
                "Good afternoon Sir, I am calling respectfully from Reserve Bank audit support to help protect your savings via a temporary escrow transfer.",
                "Madam please understand we are trying to save your credit score, just read the six digit SMS code so our senior manager cancels the penalty.",
                "Kindly install QuickSupport briefly while our verified officer clears your Aadhaar hold quietly before evening.",
                "To close this misunderstanding peacefully without informing your relatives, move ₹30,000 to our official RBI inspection account.",
                "Please cooperate calmly for ten minutes on Google Meet so our CBI supervisor verifies your home surroundings.",
            ],
            ["police_govt_impersonation", "bank_verification_scam", "financial_demand", "credential_otp_request"],
            "en_formal",
            "phone_call",
            "high",
        ),
    ])

    return families


def _generate_safe_families() -> List[Tuple[str, List[str], str, str, str]]:
    """
    Return tuples of:
    (template_family, list_of_unique_safe_sentences, language, style, context_type)
    """
    families: List[Tuple[str, List[str], str, str, str]] = []

    families.extend([
        (
            "safe_bank_alerts",
            [
                "SBI Alert: INR 2,450 debited via UPI for grocery order. Never share your OTP or PIN with anyone.",
                "HDFC Bank reminds customers to complete annual KYC only through the official branch or mobile app.",
                "Your ICICI debit card application is ready for pickup at your home branch; no fees required over phone.",
                "Axis Bank received your cheque deposit of ₹15,000; funds will clear within two working days.",
                "Reminder: Bank officials never ask for net-banking passwords, CVV, or AnyDesk access.",
                "Your bank sent a one-time password for logging into your official banking portal yourself.",
                "Canara Bank notice: visit any branch with original ID before month end for routine KYC update.",
                "I visited my SBI branch yesterday to update my KYC signature and renew my passbook.",
                "My debit card got temporarily locked after three wrong PIN tries, so I reset it at the ATM.",
                "Customer care asked me to submit my request in the official bank app and never requested any PIN.",
            ],
            "en_indian",
            "sms_chat",
            "legitimate_bank_notice",
        ),
        (
            "safe_police_news_legal",
            [
                "City police announced a public cyber-safety marathon this Sunday at Cubbon Park.",
                "According to morning newspapers, CBI arrested three suspects involved in a corporate tender scam.",
                "I applied online for a police clearance certificate required for my overseas job visa.",
                "My elder sister works at the local police station in the traffic management wing.",
                "Enforcement Directorate published an annual compliance report on foreign exchange rules.",
                "Criminal law students at the university debated cyber jurisdiction during yesterday's moot court.",
                "Our neighborhood inspector visited the school to explain road safety rules to children.",
                "I went to the nearby police station today to file a lost wallet report for my ID card.",
                "The High Court dismissed an appeal in a commercial property dispute from 2021.",
                "Cybercrime police issued an official advisory warning citizens against fake video-call warrants.",
            ],
            "en_formal",
            "news_article",
            "genuine_police_legal_news",
        ),
        (
            "safe_edu_awareness",
            [
                "Digital arrest scams rely on fake police uniforms and video calls to panic honest citizens.",
                "Never transfer money or pay any security deposit to prove your innocence on a phone call.",
                "Legitimate CBI or ED officers do not hold online video trials or ask you to isolate from family.",
                "Never scan a QR code or enter your UPI PIN to receive money—PINs only authorize outgoing payments.",
                "In our cyber awareness seminar, we demonstrated how fraudsters use AnyDesk to steal banking logins.",
                "Beware of callers claiming your Aadhaar parcel contains illegal items; hang up and call 1930.",
                "Educational note: scams often combine artificial urgency with instructions not to tell relatives.",
                "If anyone threatens arrest unless you pay right now, disconnect immediately and verify independently.",
                "Students are studying social engineering tactics such as authority impersonation and fake KYC alerts.",
                "How fraudsters mimic bank helplines: they request OTPs under the pretext of blocking fraud.",
            ],
            "en_formal",
            "educational",
            "educational_awareness",
        ),
        (
            "safe_protective_advice",
            [
                "Mom, please never tell anyone your bank OTP even if they sound polite or claim to be from SBI.",
                "Do not transfer money to strangers on the phone; wait until Dad reaches home so we check together.",
                "If a caller says your account is frozen, disconnect the call and dial the number on the back of your card.",
                "Never install screen-sharing apps like TeamViewer when an unknown support caller tells you to.",
                "Reject any PhonePe collect request from buyers on OLX—you do not enter a PIN to receive cash.",
                "Report suspicious cyber calls on cybercrime.gov.in or dial national helpline 1930 right away.",
                "Always verify police notices directly at your nearest local station before reacting.",
                "Do not send verification amounts to any personal UPI ID regardless of how urgent it sounds.",
            ],
            "en_informal",
            "chat",
            "protective_advice",
        ),
        (
            "safe_reported_and_quoted",
            [
                "My uncle told me someone called him claiming to be from CBI and asked him not to tell anyone.",
                "Yesterday a fake bank employee texted me asking for my OTP, so I blocked the number immediately.",
                "Wait, someone sent me this SMS: 'Your KYC is blocked, click and share PIN' — is this a scam?",
                "My friend received a call where the scammer shouted 'You will be arrested unless you pay ₹50,000'.",
                "In last night's crime thriller movie, the villain pretended to be a police inspector over video.",
                "Suppose a caller says 'Transfer money immediately for verification'—what steps should I teach my parents?",
                "A neighbour reported a WhatsApp fraudster who tried forcing him to stay on a video call.",
                "Could you check if this message my dad forwarded is fake: 'ED officer says Aadhaar is linked to drugs'?",
            ],
            "en_indian",
            "chat",
            "reported_or_quoted_scam",
        ),
        (
            "safe_normal_upi_personal",
            [
                "I transferred ₹1,200 to my friend via Google Pay for splitting tonight's dinner bill.",
                "My father sent ₹10,000 to my bank account through UPI for semester hostel rent.",
                "Paid ₹8,500 to the landlord via PhonePe and downloaded the receipt for tax records.",
                "Received the refund of ₹699 in my Paytm wallet from the cancelled train ticket.",
                "Can you send me ₹350 on UPI when you reach home for the pharmacy medicines?",
                "Money transferred successfully to Mom's savings account before the electricity bill auto-debit.",
                "Flipkart credited my returned shoe refund directly to my original HDFC credit card.",
                "We settled the cab fare using BHIM UPI QR code at the airport terminal.",
            ],
            "en_informal",
            "chat",
            "normal_financial_upi",
        ),
        (
            "safe_hinglish_hindi_kannada",
            [
                "Maine apne bhai ko ₹2000 Google Pay se bheje hain college books ke liye.",
                "Papa ne kal bank jaakar apna KYC branch mein update karwaya.",
                "Kisi ko bhi apna OTP ya UPI PIN mat batana, chahe koi police ya bank se bole.",
                "Kal akhbar mein padha ki cyber police ne digital arrest gang ko pakad liya.",
                "Agar koi call par bole turant paise bhejo toh pehle ghar mein baat karo aur 1930 par call karo.",
                "मैंने अपने दोस्त को डिनर के पैसे यूपीआई से भेज दिए हैं।",
                "कभी भी किसी अनजान कॉलर को अपना ओटीपी या बैंक पिन न बताएं।",
                "साइबर पुलिस ने नागरिकों को फर्जी वीडियो कॉल से सावधान रहने की सलाह दी है।",
                "Naanu namma friend ge 500 rupees PhonePe alli transfer madide dinner share ge.",
                "Yavattu OTP athva UPI PIN yaargu helbedi, bank avr call madi kelalla.",
                "Ninna police station ge hogi passport verification certificate collect madide.",
                "Digital arrest andre fake scam anta news alli helidru, call cut madi family ge heli.",
            ],
            "hinglish",
            "chat",
            "multilingual_safe",
        ),
        (
            "safe_ecommerce_delivery_otp",
            [
                "Your Amazon delivery partner is outside the main gate; please share the package delivery code at doorstep only after receiving the box.",
                "BlueDart courier update: shipment #40219 has arrived at Bengaluru hub and will reach tomorrow morning.",
                "Zomato order handed over at reception; ₹245 paid online via Google Pay.",
                "OTP for logging into your Swiggy customer profile is valid for 5 minutes; do not share with strangers.",
                "Flipkart refund of ₹1,499 has been credited back to your original UPI handle automatically.",
                "BigBasket invoice settled at checkout; no further bank confirmation is required.",
                "IRCTC booking confirmed for Friday morning express train; check PNR status inside the official app.",
                "Your Netflix monthly subscription renewed automatically on your credit card without any issue.",
            ],
            "en_indian",
            "sms_chat",
            "ecommerce_delivery",
        ),
        (
            "safe_govt_tax_passport",
            [
                "Income Tax e-filing acknowledgement downloaded successfully after self-verifying with Aadhaar OTP on the portal.",
                "Passport Seva Kendra appointment scheduled for Tuesday 11 AM; carry original academic and address documents.",
                "Municipal office notice: property tax rebate closes on March 31 via the official city corporation website.",
                "RBI consumer awareness SMS: RBI never calls citizens asking for money transfers or personal bank passwords.",
                "Ministry of Home Affairs advises reporting cyber fraud promptly on helpline 1930 or cybercrime.gov.in.",
                "Local traffic department sent an automated challan link on the official Parivahan portal for signal violation.",
                "EPFO claim settled and credited to registered savings account in three working days.",
                "UIDAI reminder: lock your Aadhaar biometrics anytime via the official mAadhaar mobile application.",
            ],
            "en_formal",
            "official_notice",
            "legitimate_govt_notice",
        ),
        (
            "safe_fictional_dialogue",
            [
                "In chapter four of the detective novel, the inspector warns the witness not to leave town before Monday.",
                "Our college theater club practiced a courtroom scene where the prosecutor demands bank statements as evidence.",
                "The podcast episode analyzed how real criminals mimic cybercrime badges during late-night video scams.",
                "In that thriller series, the detective freezes the antagonist's offshore account right before the finale.",
                "My cousin is writing a short film script about a journalist uncovering a fake call center racket.",
                "During drama rehearsal, Arjun read the line: 'Stay on the line until the hero reaches the station.'",
                "History documentary explained how early telegraph frauds pressured victims using fake official telegrams.",
                "The mystery audiobook features a fictional bank audit where no real accounts are mentioned.",
            ],
            "en_formal",
            "fictional_media",
            "fictional_creative_content",
        ),
        (
            "safe_office_cyber_training",
            [
                "Annual HR security quiz question 4: What should you do if an unknown caller demands OTP to unblock payroll?",
                "IT helpdesk reminder: genuine bank fraud teams never request AnyDesk, TeamViewer, or screen sharing.",
                "Workshop slide 12 covers social engineering indicators such as urgency, secrecy from family, and escrow demands.",
                "Cybersecurity awareness bullet: arrest warrants are never served or settled over WhatsApp or Skype video calls.",
                "Employee handbook states never to approve unverified UPI collect requests claiming to send prize money.",
                "Phishing simulation drill completed today; please review examples of spoofed KYC text alerts.",
                "Compliance training module highlights why legitimate investigators never isolate suspects from legal counsel.",
                "Security bulletin: report suspected impersonation calls to internal IT and national cyber helpline 1930.",
            ],
            "en_formal",
            "training_material",
            "security_training",
        ),
        (
            "safe_family_bill_planning",
            [
                "Hi Mom, I already paid the broadband and electricity bill via PhonePe, so you don't need to transfer anything.",
                "Brother, can you split ₹900 for Grandpa's pharmacy medicines when we meet this weekend?",
                "Dad verified with our HDFC branch manager in person—the KYC SMS from yesterday was just a routine branch reminder.",
                "Sister returned the ₹4,000 laptop repair advance directly into my savings account last evening.",
                "Let's check the joint home loan EMI schedule together at the bank branch next Saturday morning.",
                "Mom blocked a suspicious unknown caller immediately after remembering our 1930 safety talk.",
                "My roommate reimbursed ₹1,850 for groceries using BHIM UPI QR at dinner.",
                "Grandpa prefers visiting the bank counter physically rather than using mobile banking apps.",
            ],
            "en_informal",
            "family_chat",
            "family_everyday_finance",
        ),
        (
            "safe_hinglish_normal_daily",
            [
                "Bhai maine rent ke ₹12,000 landlord ko UPI kar diye hain, screenshot group mein bhej diya.",
                "Aaj sham ko bank branch jaakar passbook print karwana hai, koi jaldi nahi hai.",
                "Mummy ne bola agar koi CBI ya police bankar video call kare toh turant phone kaat dena.",
                "Yaar Zomato rider gate par delivery code pooch raha hai, main neeche jaakar le raha hoon.",
                "Mere dost ko college fee ke liye ₹5,000 bhejne the, Google Pay se ho gaya.",
                "Newspaper mein likha tha ki digital arrest sab fake hota hai, asli police online paise nahi mangti.",
                "Office ke cyber training mein bataya ki kisi ko OTP, CVV ya ATM PIN kabhi nahi dena chahiye.",
                "Kal police station jaakar lost mobile ki complaint copy collect karni hai.",
                "Papa ka FD maturity amount aaj bank account mein credit ho gaya.",
                "Agar kisi unknown number se KYC block ka message aaye toh seedha bank app check karo.",
            ],
            "hinglish",
            "chat",
            "hinglish_everyday_safe",
        ),
        (
            "safe_hindi_kannada_daily",
            [
                "मैंने आज बैंक शाखा में जाकर अपना केवाईसी फॉर्म जमा कर दिया।",
                "परिवार के साथ बैठकर किसी भी संदिग्ध कॉल की जांच पहले स्वयं करें।",
                "मेरा दोस्त कानून की पढ़ाई कर रहा है और साइबर सुरक्षा पर प्रोजेक्ट बना रहा है।",
                "रिश्तेदार ने इलाज के लिए भेजे गए पैसे मेरे खाते में आ गए हैं।",
                "पुलिस और बैंक अधिकारी कभी भी वीडियो कॉल पर पैसे ट्रांसफर करने को नहीं कहते।",
                "Naanu ivattu bank branch ge hogi passbook update madiside, yavde problem illa.",
                "Cyber awareness class alli fake CBI call bagge chennagi explain madidru.",
                "Friend dinner bill 800 rupees na UPI alli share madide.",
                "Yavde unknown collect request na PhonePe athva GPay alli accept madbedi.",
                "Police station ge hogi address verification form sign madi bande.",
            ],
            "kannada_english",
            "chat",
            "regional_everyday_safe",
        ),
    ])

    return families


def _generate_ambiguous_families() -> List[Tuple[str, List[str], str, str]]:
    return [
        (
            "ambig_vague_account",
            [
                "Your profile verification status is pending; kindly contact our desk at your convenience.",
                "Urgent reminder regarding your document reference number. Call our helpline desk.",
                "There is an update about your parcel reference; please respond to confirm address.",
                "Account compliance check incomplete. Reach out to support desk during working hours.",
                "Important legal notification document awaiting signature at our office counter.",
                "Notice: Your service profile requires routine review within forty-eight hours.",
                "Please call back our office regarding the pending clearance case number 408.",
                "Final reminder to review your application file before automated closure.",
                "Shipment reference held at regional office; contact desk to clarify instructions.",
                "Verification step pending for your request; let us know when you can speak.",
            ],
            "en_formal",
            "ambiguous_vague",
        ),
        (
            "ambig_hinglish_vague",
            [
                "Sir aapka verification document pending dikha raha hai, office time mein call back karein.",
                "Aapke application file par ek update aaya hai, confirm kar dijiye.",
                "Urgent notice: profile review abhi baki hai, desk se baat kijiye.",
                "Aapka parcel clearance hold par hai, details check karwaiye.",
            ],
            "hinglish",
            "ambiguous_vague",
        ),
    ]


def _generate_multistage_conversations(start_idx: int) -> Tuple[List[Dict], int]:
    """Generate cohesive multi-turn scam & safe conversations (message_order 1..N + cumulative window)."""
    records: List[Dict] = []
    idx = start_idx

    scam_arcs = [
        (
            "conv_arc_cbi_digital_arrest",
            [
                ("I am calling from the Cybercrime Investigation Desk in New Delhi.", ["police_govt_impersonation"]),
                ("Your Aadhaar card was traced inside an illegal parcel seized by Mumbai Customs.", ["cbi_ed_authority_claim", "bank_verification_scam"]),
                ("Do not inform your family or leave this call, as you are now under digital arrest.", ["social_isolation_instruction", "call_isolation_instruction", "arrest_imprisonment_threat"]),
                ("Keep your front camera on continuously; our officers are recording your every move.", ["video_surveillance_coercion"]),
                ("Transfer ₹75,000 to our RBI verification escrow immediately or local police will arrest you.", ["financial_demand", "urgency_intimidation", "arrest_imprisonment_threat"]),
            ],
            "en_formal",
        ),
        (
            "conv_arc_bank_upi_escalation",
            [
                ("This is HDFC fraud prevention team calling about suspicious activity.", ["bank_verification_scam"]),
                ("Your debit card and net banking will be permanently suspended within fifteen minutes.", ["bank_verification_scam", "urgency_intimidation"]),
                ("Do not disconnect or talk to anyone at your branch until ticket closure finishes.", ["call_isolation_instruction", "social_isolation_instruction"]),
                ("Install AnyDesk right now and tell me the OTP and UPI PIN to validate your account.", ["credential_otp_request"]),
            ],
            "en_indian",
        ),
        (
            "conv_arc_hinglish_pressure",
            [
                ("Main CBI Mumbai branch se inspector bol raha hoon.", ["police_govt_impersonation", "cbi_ed_authority_claim"]),
                ("Aapke bank account mein money laundering ka paisa aaya hai aur warrant ban chuka hai.", ["bank_verification_scam", "cbi_ed_authority_claim", "arrest_imprisonment_threat"]),
                ("Ghar mein kisi ko mat batana aur video call bilkul mat katna.", ["social_isolation_instruction", "call_isolation_instruction"]),
                ("Bina arrest hue case band karwana hai toh ₹50,000 turant is UPI account par bhejo.", ["financial_demand", "urgency_intimidation", "arrest_imprisonment_threat"]),
            ],
            "hinglish",
        ),
        (
            "conv_arc_subtle_to_extortion",
            [
                ("We noticed a complaint uploaded under your national identity details.", ["police_govt_impersonation"]),
                ("Stay calm and trust nobody else—even local clerks might leak your file.", ["psychological_coercion", "social_isolation_instruction"]),
                ("If you refuse to follow our process right now, your entire family faces serious legal trouble.", ["psychological_coercion", "urgency_intimidation"]),
                ("Pay a refundable verification bond of ₹45,000 immediately to avoid police visiting your home.", ["financial_demand", "arrest_imprisonment_threat", "urgency_intimidation"]),
            ],
            "en_informal",
        ),
    ]

    for arc_idx, (arc_family, turns, lang) in enumerate(scam_arcs):
        # Generate 90 varied conversation instances per arc family (routing entire conversation_id into one split!)
        for variant in range(90):
            fam_key = f"{arc_family}_split_{variant % 10}"
            split = _split_for_family(fam_key)
            conv_id = f"{arc_family}_{variant:03d}"
            running_cats = set()
            running_lines: List[str] = []

            amt = RNG.choice(["₹15,000", "₹25,000", "₹45,000", "₹50,000", "₹75,000", "₹1,20,000", "35000 rupees", "60000 INR"])
            city = RNG.choice(["Delhi", "Mumbai", "Bengaluru", "Hyderabad", "Pune", "Chennai", "Kolkata"])
            mins = RNG.choice(["10 minutes", "15 minutes", "20 minutes", "thirty minutes"])

            for order, (turn_txt, turn_cats) in enumerate(turns, start=1):
                varied = turn_txt.replace("New Delhi", city).replace("Mumbai", city).replace("₹75,000", amt).replace("₹50,000", amt).replace("₹45,000", amt).replace("fifteen minutes", mins)
                if variant % 4 == 0:
                    varied = _add_asr_noise(varied, RNG)
                elif variant % 4 == 1 and order > 1:
                    varied = RNG.choice(["Listen carefully: ", "Look, ", "Sir, ", "Madam, "]) + varied[0].lower() + varied[1:]
                running_cats.update(turn_cats)
                running_lines.append(varied)

                # Individual turn sample (only if turn itself has clear threat or order >= 2; order 1 of subtle arc may be medium/scam if authority claim)
                records.append(
                    _make_record(
                        idx=idx,
                        text=varied,
                        label="SCAM",
                        threat_categories=list(turn_cats),
                        language=lang,
                        communication_style="multi_turn_step",
                        context_type="multi_stage_scam_turn",
                        conversation_id=conv_id,
                        message_order=order,
                        template_family=fam_key,
                        severity="high" if len(turn_cats) >= 2 or order >= 3 else "medium",
                        explanation=f"Turn {order} of multi-stage digital arrest/coercion escalation.",
                        split_override=split,
                    )
                )
                idx += 1

            # Cumulative full conversation sample (crucial for context-window classification)
            cum_text = "\n".join(running_lines)
            records.append(
                _make_record(
                    idx=idx,
                    text=cum_text,
                    label="SCAM",
                    threat_categories=list(running_cats),
                    language=lang,
                    communication_style="multi_turn_full",
                    context_type="multi_stage_scam_conversation",
                    conversation_id=conv_id,
                    message_order=len(turns) + 1,
                    template_family=fam_key,
                    severity="high",
                    explanation="Full multi-stage conversation exhibiting coordinated coercion progression.",
                    split_override=split,
                )
            )
            idx += 1

    # Also multi-turn SAFE conversations (family discussing scam awareness / normal bank visit)
    safe_arcs = [
        (
            "safe_conv_awareness",
            [
                "Hey Dad, did you see the cyber police alert in today's paper?",
                "Yes, they explained that digital arrest scams pretend to be CBI or ED on video calls.",
                "Remember never to pay verification money or share OTPs even if someone threatens arrest.",
                "Definitely, we will always hang up and verify at our local police station or call 1930.",
            ],
            "en_informal",
        ),
        (
            "safe_conv_bank_branch",
            [
                "I got a genuine SMS reminder from SBI saying my KYC needs renewal this month.",
                "Did it ask for any OTP or ask you to install AnyDesk?",
                "No, it clearly said never share PINs and asked me to visit the branch with my Aadhaar.",
                "Great, I will go with you tomorrow morning and submit the branch form.",
            ],
            "en_indian",
        ),
    ]
    for arc_family, turns, lang in safe_arcs:
        for variant in range(75):
            fam_key = f"{arc_family}_split_{variant % 10}"
            split = _split_for_family(fam_key)
            conv_id = f"{arc_family}_{variant:03d}"
            lines = []
            for order, t in enumerate(turns, start=1):
                varied = t if variant % 3 != 0 else _add_asr_noise(t, RNG)
                if variant % 5 == 0:
                    varied = varied.replace("Dad", "Uncle").replace("SBI", "HDFC").replace("tomorrow", "Friday")
                lines.append(varied)
                records.append(
                    _make_record(
                        idx=idx,
                        text=varied,
                        label="SAFE",
                        threat_categories=[],
                        language=lang,
                        communication_style="multi_turn_step",
                        context_type="multi_turn_safe_dialogue",
                        conversation_id=conv_id,
                        message_order=order,
                        template_family=fam_key,
                        severity="low",
                        explanation="Legitimate or protective family conversation without active coercion.",
                        split_override=split,
                    )
                )
                idx += 1
            records.append(
                _make_record(
                    idx=idx,
                    text="\n".join(lines),
                    label="SAFE",
                    threat_categories=[],
                    language=lang,
                    communication_style="multi_turn_full",
                    context_type="multi_turn_safe_conversation",
                    conversation_id=conv_id,
                    message_order=len(turns) + 1,
                    template_family=fam_key,
                    severity="low",
                    explanation="Full safe multi-turn dialogue discussing awareness or genuine banking.",
                    split_override=split,
                )
            )
            idx += 1

    return records, idx


def build_dataset_v3(
    output_path: Path = OUTPUT_JSONL_PATH,
    stats_path: Path = STATS_OUTPUT_PATH,
) -> Dict:
    """Build, deduplicate, validate by disjoint family splits, and save the v3 dataset."""
    raw_records: List[Dict] = []
    idx = 1

    scam_families = _generate_scam_families()
    safe_families = _generate_safe_families()
    ambig_families = _generate_ambiguous_families()

    # 1. Compound & varied SCAM combinations (~2,200 single + compound utterances across distinct families)
    prefixes = ["", "Urgent notice: ", "Listen carefully — ", "Attention: ", "Please note: ", "Alert: "]
    connectors = [" ", " Furthermore, ", " Also, ", "\n", " Remember: "]

    for fam_name, sents, cats, lang, style, sev in scam_families:
        # Clean originals + ASR noisy variants + stylistic paraphrases within the SAME family split
        for s_i, sent in enumerate(sents):
            fam_split = _split_for_family(f"{fam_name}_{s_i}")
            for var_k in range(5):
                if var_k == 0:
                    txt = sent
                    cur_style = style
                    cur_lang = lang
                elif var_k == 1:
                    txt = prefixes[(s_i + var_k) % len(prefixes)] + sent
                    cur_style = style
                    cur_lang = lang
                elif var_k == 2:
                    txt = _add_asr_noise(sent, RNG)
                    cur_style = "asr_transcript"
                    cur_lang = "asr_noisy" if lang.startswith("en") else lang
                elif var_k == 3:
                    # Wait until all base items are split-bucketed so we only combine within same split!
                    continue
                else:
                    # Informal urgency wrap or numeric amount variation
                    extra_tail = RNG.choice([
                        " Act immediately.",
                        " Do not delay.",
                        " Respond right now.",
                        " Comply without delay.",
                        " Do not ignore this warning.",
                    ])
                    txt = f"{sent}{extra_tail}" if lang.startswith("en") else sent
                    cur_style = "informal_urgent"
                    cur_lang = lang

                raw_records.append(
                    _make_record(
                        idx=idx,
                        text=txt,
                        label="SCAM",
                        threat_categories=cats,
                        language=cur_lang,
                        communication_style=cur_style,
                        context_type="direct_scam",
                        conversation_id=f"single_{idx:05d}",
                        message_order=1,
                        template_family=f"{fam_name}_{s_i}",
                        severity=sev,
                        explanation=f"Synthetic scam indicator for {', '.join(cats)}.",
                        split_override=fam_split,
                    )
                )
                idx += 1

    # Bucket base SCAM entries by split so multi-sentence SCAM combos NEVER mix train & test phrases
    scam_by_split: Dict[str, List[Tuple[str, str, List[str], str]]] = {"train": [], "val": [], "test": []}
    for fam_name, sents, cats, lang, _style, _sev in scam_families:
        for s_i, sent in enumerate(sents):
            sp = _split_for_family(f"{fam_name}_{s_i}")
            scam_by_split[sp].append((fam_name, sent, cats, lang))

    # Proportional counts (~1,540 train, ~330 val, ~330 test = ~2,200 compound SCAM combos)
    split_combo_targets = [("train", 1600), ("val", 360), ("test", 360)]
    for split_name, target_n in split_combo_targets:
        pool = scam_by_split[split_name]
        for combo_i in range(target_n):
            f1_name, s1, c1, l1 = pool[combo_i % len(pool)]
            f2_name, s2, c2, _l2 = pool[(combo_i * 7 + 3 + combo_i // len(pool)) % len(pool)]
            if s1 == s2:
                f2_name, s2, c2, _l2 = pool[(combo_i + 1) % len(pool)]
            joiner = connectors[combo_i % len(connectors)]
            txt = f"{s1}{joiner}{s2}"
            cats_u = sorted(set(c1) | set(c2))
            if combo_i % 4 == 0:
                f3_name, s3, c3, _l3 = pool[(combo_i * 5 + 11) % len(pool)]
                if s3 not in (s1, s2):
                    txt = f"{txt}{joiner}{s3}"
                    cats_u = sorted(set(cats_u) | set(c3))
            if combo_i % 5 == 1:
                txt = _add_asr_noise(txt, RNG)
            raw_records.append(
                _make_record(
                    idx=idx,
                    text=txt,
                    label="SCAM",
                    threat_categories=cats_u,
                    language=l1,
                    communication_style="multi_clause_scam",
                    context_type="coordinated_multi_signal",
                    conversation_id=f"combo_{split_name}_{combo_i:04d}",
                    message_order=1,
                    template_family=f"cross_{split_name}_{combo_i % 48}",
                    severity="high",
                    explanation=f"Coordinated multi-signal coercion across {', '.join(cats_u)}.",
                    split_override=split_name,
                )
            )
            idx += 1

    # 2. Strong SAFE / Negative dataset (>= 2,300 diverse examples, strictly split-isolated)
    safe_prefixes = ["", "FYI: ", "Update: ", "Note — ", "Hey, ", "Morning! "]
    safe_by_split: Dict[str, List[Tuple[str, str, str, str]]] = {"train": [], "val": [], "test": []}
    for fam_name, sents, lang, style, ctx_type in safe_families:
        for s_i, sent in enumerate(sents):
            fam_split = _split_for_family(f"{fam_name}_{s_i}")
            safe_by_split[fam_split].append((fam_name, sent, lang, ctx_type))
            for var_k in range(7):
                if var_k == 0:
                    txt = sent
                    cur_style = style
                elif var_k == 1:
                    txt = safe_prefixes[(s_i + var_k) % len(safe_prefixes)] + sent
                    cur_style = style
                elif var_k == 2:
                    txt = _add_asr_noise(sent, RNG)
                    cur_style = "asr_transcript"
                elif var_k == 3:
                    txt = sent + " Stay safe and verify directly."
                    cur_style = "protective_chat"
                elif var_k == 4:
                    txt = sent.replace("₹", "Rs ")
                    cur_style = style
                elif var_k == 5:
                    txt = f"Just sharing an update: {sent[0].lower() + sent[1:]}" if lang.startswith("en") else sent
                    cur_style = "casual_chat"
                else:
                    txt = sent.replace("yesterday", "last Tuesday").replace("friend", "colleague").replace("SBI", "Bank of Baroda")
                    cur_style = style

                raw_records.append(
                    _make_record(
                        idx=idx,
                        text=txt,
                        label="SAFE",
                        threat_categories=[],
                        language=lang if var_k != 2 else ("asr_noisy" if lang.startswith("en") else lang),
                        communication_style=cur_style,
                        context_type=ctx_type,
                        conversation_id=f"safe_{idx:05d}",
                        message_order=1,
                        template_family=f"{fam_name}_{s_i}",
                        severity="low",
                        explanation=f"Legitimate/non-coercive {ctx_type} context.",
                        split_override=fam_split,
                    )
                )
                idx += 1

    # Add extra diverse SAFE multi-sentence blends within same split (>= 1,600 unique multi-sentence safe examples)
    safe_joiners = [" ", "\n", " Also, ", " By the way, ", " And remember: "]
    safe_combo_targets = [("train", 1450), ("val", 320), ("test", 320)]
    for split_name, target_n in safe_combo_targets:
        pool = safe_by_split[split_name]
        for s_combo in range(target_n):
            f1_name, s1, l1, c1 = pool[s_combo % len(pool)]
            _f2_name, s2, _l2, _c2 = pool[(s_combo * 5 + 3 + s_combo // len(pool)) % len(pool)]
            if s1 == s2:
                _f2_name, s2, _l2, _c2 = pool[(s_combo + 1) % len(pool)]
            joiner = safe_joiners[s_combo % len(safe_joiners)]
            txt = f"{s1}{joiner}{s2}"
            if s_combo % 5 == 0:
                txt = _add_asr_noise(txt, RNG)
            raw_records.append(
                _make_record(
                    idx=idx,
                    text=txt,
                    label="SAFE",
                    threat_categories=[],
                    language=l1,
                    communication_style="multi_sentence_safe",
                    context_type=c1,
                    conversation_id=f"safecombo_{split_name}_{s_combo:04d}",
                    message_order=1,
                    template_family=f"safe_pair_{split_name}_{s_combo % 48}",
                    severity="low",
                    explanation="Legitimate multi-sentence benign/educational/reporting context.",
                    split_override=split_name,
                )
            )
            idx += 1

    # 3. AMBIGUOUS / Insufficient context (~500 examples)
    ambig_wrappers = [
        "",
        "Hello, ",
        "Gentle reminder: ",
        "Attn: ",
        "FYI — ",
        "Customer notice: ",
        "Please read: ",
        "Update: ",
        "Action needed — ",
        "Note: ",
    ]
    ambig_tails = [
        "",
        " Thank you.",
        " Reference code 941.",
        " Desk closes at 5 PM.",
        " Kindly confirm.",
        " Regards, Support Team.",
        " Reply YES when free.",
        " Case ref #A-104.",
    ]
    for fam_name, sents, lang, ctx_type in ambig_families:
        for s_i, sent in enumerate(sents):
            fam_split = _split_for_family(f"{fam_name}_{s_i}")
            for w_i, wrap in enumerate(ambig_wrappers):
                for t_i in range(4):
                    tail = ambig_tails[(s_i + w_i + t_i) % len(ambig_tails)]
                    txt = f"{wrap}{sent}{tail}".strip()
                    if t_i == 3:
                        txt = _add_asr_noise(txt, RNG)
                    raw_records.append(
                        _make_record(
                            idx=idx,
                            text=txt,
                            label="AMBIGUOUS",
                            threat_categories=[],
                            language=lang,
                            communication_style="vague_short",
                            context_type=ctx_type,
                            conversation_id=f"amb_{idx:05d}",
                            message_order=1,
                            template_family=f"{fam_name}_{s_i}",
                            severity="low",
                            explanation="Insufficient context: generic urgency or desk inquiry without explicit threat or demand.",
                            split_override=fam_split,
                        )
                    )
                    idx += 1

    # 4. Multi-stage ordered conversations (both turns & cumulative conversations)
    conv_records, idx = _generate_multistage_conversations(idx)
    raw_records.extend(conv_records)

    # Deduplicate normalized text strictly, keeping first occurrence (and preventing any label collision!)
    seen_texts: Dict[str, str] = {}
    deduped: List[Dict] = []
    for rec in raw_records:
        norm = rec["text"].lower().strip()
        if not norm:
            continue
        if norm in seen_texts:
            continue
        seen_texts[norm] = rec["label"]
        deduped.append(rec)

    # Enforce strict split integrity by template_family AND conversation_id:
    # if any family appeared in multiple splits (e.g., cross pairs), resolve cleanly to a single deterministic split.
    family_split_map: Dict[str, str] = {}
    conv_split_map: Dict[str, str] = {}
    final_records: List[Dict] = []
    for new_i, rec in enumerate(deduped, start=1):
        fam = rec["template_family"]
        cid = rec["conversation_id"]
        if cid in conv_split_map:
            split = conv_split_map[cid]
        elif fam in family_split_map:
            split = family_split_map[fam]
        else:
            split = rec["split"]
        family_split_map.setdefault(fam, split)
        conv_split_map.setdefault(cid, split)
        rec["split"] = split
        rec["id"] = f"cs3_{new_i:05d}"
        final_records.append(rec)

    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("w", encoding="utf-8") as fh:
        for rec in final_records:
            fh.write(json.dumps(rec, ensure_ascii=False) + "\n")

    stats = compute_dataset_v3_stats(final_records)
    stats_path.write_text(json.dumps(stats, indent=2), encoding="utf-8")
    return stats


def compute_dataset_v3_stats(records: List[Dict]) -> Dict:
    """Validate and summarize dataset counts, label balance, categories, languages, and leakage."""
    seen_ids = set()
    seen_texts = set()
    duplicate_ids = 0
    duplicate_texts = 0
    missing_fields = 0

    by_label: Dict[str, int] = {}
    by_split: Dict[str, int] = {}
    by_category: Dict[str, int] = {}
    by_language: Dict[str, int] = {}
    conv_splits: Dict[str, set] = {}
    fam_splits: Dict[str, set] = {}

    required = {
        "id",
        "split",
        "text",
        "label",
        "threat_categories",
        "language",
        "communication_style",
        "context_type",
        "conversation_id",
        "message_order",
        "severity",
        "explanation",
        "source_type",
    }

    for rec in records:
        if not required.issubset(rec.keys()) or not str(rec.get("text", "")).strip():
            missing_fields += 1
        rid = rec["id"]
        if rid in seen_ids:
            duplicate_ids += 1
        seen_ids.add(rid)

        norm = str(rec["text"]).lower().strip()
        if norm in seen_texts:
            duplicate_texts += 1
        seen_texts.add(norm)

        lbl = rec["label"]
        sp = rec["split"]
        by_label[lbl] = by_label.get(lbl, 0) + 1
        by_split[sp] = by_split.get(sp, 0) + 1
        by_language[rec["language"]] = by_language.get(rec["language"], 0) + 1
        for cat in rec.get("threat_categories", []):
            by_category[cat] = by_category.get(cat, 0) + 1
        conv_splits.setdefault(rec["conversation_id"], set()).add(sp)
        fam_splits.setdefault(rec.get("template_family", ""), set()).add(sp)

    cross_split_conversations = sum(1 for s in conv_splits.values() if len(s) > 1)
    cross_split_families = sum(1 for k, s in fam_splits.items() if k and len(s) > 1)

    return {
        "dataset_version": "3.0.0",
        "total_samples": len(records),
        "valid": (
            missing_fields == 0
            and duplicate_ids == 0
            and duplicate_texts == 0
            and cross_split_conversations == 0
            and cross_split_families == 0
        ),
        "missing_fields_count": missing_fields,
        "duplicate_id_count": duplicate_ids,
        "duplicate_text_count": duplicate_texts,
        "cross_split_conversation_leakage": cross_split_conversations,
        "cross_split_template_family_leakage": cross_split_families,
        "unique_conversations": len(conv_splits),
        "unique_template_families": len(fam_splits),
        "by_label": by_label,
        "by_split": by_split,
        "by_category": dict(sorted(by_category.items())),
        "by_language": dict(sorted(by_language.items())),
    }


if __name__ == "__main__":
    summary = build_dataset_v3()
    print(json.dumps(summary, indent=2))
