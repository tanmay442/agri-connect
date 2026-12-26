import { Link, router, usePage } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowRight,
    BookOpenText,
    CalendarClock,
    CloudRain,
    Compass,
    Fuel,
    Hammer,
    Headphones,
    Mic,
    Package,
    PhoneCall,
    Send,
    ShieldCheck,
    Users,
    Wrench,
} from 'lucide-react';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { StatusMark } from '@/components/StatusMark';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AgriShell } from '@/layouts/AgriShell';
import type { SharedProps } from '@/types';

interface Props {
    summary: Record<string, number | string | undefined>;
    hub_phone: string;
    telegram_handle: string;
}

interface QuickAction {
    href: string;
    titleEn: string;
    titleHi: string;
    descEn: string;
    descHi: string;
    icon: typeof Mic;
    primary?: boolean;
}

interface GuideItem {
    titleEn: string;
    titleHi: string;
    bodyEn: string;
    bodyHi: string;
}

export default function HelpIndex({ summary, hub_phone, telegram_handle }: Props) {
    const { props } = usePage<SharedProps>();
    const user = props.auth.user;
    const role = user?.role ?? 'farmer';
    const [lang, setLang] = useState<'hi' | 'en'>('en');
    const [message, setMessage] = useState('');
    const [sending, setSending] = useState(false);

    const handleCallback = (e: FormEvent, preset?: string, urgency = 'normal') => {
        e.preventDefault();
        const text = (preset ?? message).trim();
        if (!text) return;
        setSending(true);
        router.post(
            '/help/callback',
            { message: text, urgency },
            {
                preserveScroll: true,
                onSuccess: () => setMessage(''),
                onFinish: () => setSending(false),
            },
        );
    };

    const roleMeta: Record<
        string,
        {
            titleEn: string;
            titleHi: string;
            subEn: string;
            subHi: string;
            actions: QuickAction[];
            guides: GuideItem[];
            callbackTitleEn: string;
            callbackTitleHi: string;
            callbackPlaceholderEn: string;
            callbackPlaceholderHi: string;
            presets: Array<{ en: string; hi: string; urgency?: string }>;
        }
    > = {
        farmer: {
            titleEn: 'Farmer Help & Support',
            titleHi: 'किसान मदद और सहायता',
            subEn: 'Book by voice, check your Khata, or ask the Indore hub to call you back.',
            subHi: 'बोलकर बुकिंग करें, खाता देखें या इंदौर केंद्र से कॉल मँगवाएँ।',
            actions: [
                {
                    href: '/voice',
                    titleEn: 'Talk to Dharti Live Voice',
                    titleHi: 'धरती लाइव वॉइस से बात करें',
                    descEn: 'Speak in Hindi or English to check rates, queue, or book a machine.',
                    descHi: 'हिंदी या अंग्रेज़ी में बोलकर दाम, बारी या बुकिंग करें।',
                    icon: Mic,
                    primary: true,
                },
                {
                    href: '/bookings',
                    titleEn: 'Book a Machine (4 Steps)',
                    titleHi: 'मशीन बुक करें (4 कदम)',
                    descEn: 'Pick machine, saved field, date, and confirm with 0% GST.',
                    descHi: 'मशीन, खेत, दिन चुनें और 0% GST दर पर बुक करें।',
                    icon: CalendarClock,
                },
                {
                    href: '/billing',
                    titleEn: 'View My Khata & UPI QR',
                    titleHi: 'मेरा खाता और UPI QR देखें',
                    descEn: `Unpaid balance: ₹${summary.due_rupees ?? 0} · Open bookings: ${summary.open_bookings ?? 0}`,
                    descHi: `बकाया खाता: ₹${summary.due_rupees ?? 0} · सक्रिय बुकिंग: ${summary.open_bookings ?? 0}`,
                    icon: BookOpenText,
                },
                {
                    href: '/gps',
                    titleEn: 'Measure My Field (GPS Walk)',
                    titleHi: 'खेत नापें (GPS वॉक)',
                    descEn: 'Walk your field boundary for an instant acre/bigha estimate.',
                    descHi: 'खेत की मेड़ पर चलकर एकड़/बीघा अनुमान निकालें।',
                    icon: Compass,
                },
            ],
            guides: [
                {
                    titleEn: 'How the Fair Priority Queue works',
                    titleHi: 'निष्पक्ष बारी (स्कोर) कैसे तय होती है',
                    bodyEn: '+1 pt per day waiting (max 10), +8 if crop window closes in ≤2 days (+5 for 3–5 days), +4 after 100mm rain, +6 for crop at risk, +3 per push-back.',
                    bodyHi: 'प्रतीक्षा के हर दिन +1 अंक (अधिकतम 10), फसल समय ≤2 दिन में बंद हो तो +8 (3–5 दिन में +5), 100mm बारिश के बाद +4, जोखिम पर +6, और टलने पर +3।',
                },
                {
                    titleEn: '0% GST & Transparent Billing',
                    titleHi: '0% GST और साफ़-सुथरा बिल',
                    bodyEn: 'Agricultural machine hire carries 0% GST. Pay in cash or scan the UPI QR on your Khata bill. Sent bills are never silently altered — only adjustment lines are added.',
                    bodyHi: 'कृषि मशीन किराए पर 0% GST है। नकद या UPI QR से भुगतान करें। भेजे गए बिल कभी छिपकर नहीं बदलते।',
                },
                {
                    titleEn: 'Telegram Bot (@destr1bot)',
                    titleHi: 'टेलीग्राम बॉट (@destr1bot)',
                    bodyEn: `Message ${telegram_handle} and tap Share Contact to link your phone number for booking updates.`,
                    bodyHi: `${telegram_handle} पर संदेश भेजें और "Share Contact" दबाकर अपना नंबर जोड़ें।`,
                },
            ],
            callbackTitleEn: 'Ask Indore Hub to Call You',
            callbackTitleHi: 'इंदौर केंद्र से कॉल मँगवाएँ',
            callbackPlaceholderEn: 'e.g. Need help changing my tractor date',
            callbackPlaceholderHi: 'जैसे: ट्रैक्टर की तारीख बदलनी है',
            presets: [
                { en: 'Call me to help with a booking', hi: 'बुकिंग में मदद के लिए कॉल करें' },
                { en: 'Question about my Khata bill', hi: 'मेरे खाता बिल के बारे में पूछना है' },
            ],
        },
        operator: {
            titleEn: 'Operator Field Help',
            titleHi: 'ऑपरेटर खेत सहायता',
            subEn: 'Report breakdowns fast, follow diesel & hour-meter rules, or call dispatch.',
            subHi: 'खराबी तुरंत दर्ज करें, डीज़ल व मीटर नियम देखें या डिस्पैच को कॉल करें।',
            actions: [
                {
                    href: '/maintenance?section=tickets',
                    titleEn: '1-Tap Report Machine Breakdown',
                    titleHi: 'मशीन खराबी तुरंत दर्ज करें',
                    descEn: `Alerts mechanic & auto-notifies affected farmers (${summary.open_breakdowns ?? 0} open).`,
                    descHi: `मिस्त्री को तुरंत सूचना और किसानों को अलर्ट (${summary.open_breakdowns ?? 0} खुले)।`,
                    icon: AlertTriangle,
                    primary: true,
                },
                {
                    href: '/jobs?section=jobs',
                    titleEn: 'Open Today’s Field Jobs',
                    titleHi: 'आज के खेत काम खोलें',
                    descEn: `${summary.active_jobs ?? 0} active job(s) ready to start or complete.`,
                    descHi: `${summary.active_jobs ?? 0} काम शुरू या पूरा करने के लिए तैयार।`,
                    icon: Wrench,
                },
                {
                    href: '/jobs?section=fuel',
                    titleEn: 'Log Diesel Refill',
                    titleHi: 'डीज़ल लॉग दर्ज करें',
                    descEn: 'Record litres and hour-meter reading after every refill.',
                    descHi: 'हर रीफ़िल पर लीटर और ऑवर-मीटर रीडिंग दर्ज करें।',
                    icon: Fuel,
                },
                {
                    href: '/gps',
                    titleEn: 'GPS Field Area Check',
                    titleHi: 'GPS खेत नाप जाँचें',
                    descEn: 'Walk boundary with farmer; both operator and farmer confirm final acres.',
                    descHi: 'किसान के साथ खेत नापें; दोनों अंतिम एकड़ की पुष्टि करें।',
                    icon: Compass,
                },
            ],
            guides: [
                {
                    titleEn: 'Starting & Completing a Job (Offline Safe)',
                    titleHi: 'काम शुरू और पूरा करने के नियम',
                    bodyEn: 'Always enter start hour meter before tilling. If mobile network drops in the field, tap Start Job anyway — it queues offline and syncs automatically once signal returns.',
                    bodyHi: 'जुताई से पहले ऑवर-मीटर दर्ज करें। नेटवर्क न होने पर भी काम शुरू करें — सिग्नल आते ही डेटा सिंक हो जाएगा।',
                },
                {
                    titleEn: 'Diesel Anomaly Alert (>40 L tractor / >120 L harvester)',
                    titleHi: 'डीज़ल विसंगति चेतावनी (>40 लीटर ट्रैक्टर / >120 लीटर हार्वेस्टर)',
                    bodyEn: 'Single fills over 40 L for a tractor or 120 L for a harvester are automatically flagged for the manager. Always double-check digits before submitting.',
                    bodyHi: 'एक बार में ट्रैक्टर के लिए 40 लीटर या हार्वेस्टर के लिए 120 लीटर से अधिक डीज़ल भरने पर प्रबंधक को अलर्ट जाता है। संख्या ध्यान से जाँचें।',
                },
                {
                    titleEn: 'If Rain Interrupts Your Job',
                    titleHi: 'खेत में बारिश आने पर क्या करें',
                    bodyEn: 'Pause safely, log waiting minutes on the job card, and alert the manager below so Baarish Mode can reschedule cleanly.',
                    bodyHi: 'सुरक्षित रुकें, प्रतीक्षा समय दर्ज करें और नीचे से प्रबंधक को सूचना दें ताकि बारिश मोड प्लान बन सके।',
                },
            ],
            callbackTitleEn: 'Alert Dispatch / Mechanic Now',
            callbackTitleHi: 'डिस्पैच या मिस्त्री को तुरंत सूचना दें',
            callbackPlaceholderEn: 'e.g. Tractor tyre puncture near Depalpur road',
            callbackPlaceholderHi: 'जैसे: देपालपुर रोड पर ट्रैक्टर का टायर पंक्चर हो गया',
            presets: [
                {
                    en: 'Urgent: Machine breakdown in field — need mechanic',
                    hi: 'ज़रूरी: खेत में मशीन खराब हो गई — मिस्त्री भेजें',
                    urgency: 'urgent',
                },
                {
                    en: 'Field is wet due to rain — need manager reschedule',
                    hi: 'बारिश से खेत गीला है — प्रबंधक से बात करनी है',
                },
            ],
        },
        mechanic: {
            titleEn: 'Mechanic Workshop Help',
            titleHi: 'मिस्त्री वर्कशॉप सहायता',
            subEn: 'Service intervals, low-stock parts alerts, and urgent owner escalations.',
            subHi: 'सर्विस नियम, कम स्टॉक पार्ट्स और मालिक/प्रबंधक को तुरंत सूचना।',
            actions: [
                {
                    href: '/maintenance?section=tickets',
                    titleEn: 'Active Breakdown Tickets',
                    titleHi: 'खुले मरम्मत टिकट',
                    descEn: `${summary.open_tickets ?? 0} open breakdown(s) needing repair or verification.`,
                    descHi: `${summary.open_tickets ?? 0} मशीन मरम्मत के लिए बाकी।`,
                    icon: Wrench,
                    primary: true,
                },
                {
                    href: '/maintenance?section=parts',
                    titleEn: 'Spare Parts Inventory',
                    titleHi: 'स्पेयर पार्ट्स स्टॉक',
                    descEn: `${summary.low_stock_parts ?? 0} part(s) at or below reorder level.`,
                    descHi: `${summary.low_stock_parts ?? 0} पार्ट्स कम स्टॉक पर हैं।`,
                    icon: Package,
                },
                {
                    href: '/tools',
                    titleEn: 'Small Tools Checkout / Return',
                    titleHi: 'छोटे औज़ार जारी / वापसी',
                    descEn: `${summary.active_tool_loans ?? 0} tool(s) currently checked out.`,
                    descHi: `${summary.active_tool_loans ?? 0} औज़ार अभी बाहर दिए गए हैं।`,
                    icon: Hammer,
                },
            ],
            guides: [
                {
                    titleEn: '250-Hour Preventive Service Rule',
                    titleHi: '250 घंटे सर्विस नियम',
                    bodyEn: 'Every tractor and harvester is scheduled for oil, filter, and hydraulic inspection every 250 engine hours. Mark tickets repaired only after test-running.',
                    bodyHi: 'हर 250 इंजन घंटे पर ऑयल, फ़िल्टर और हाइड्रोलिक जाँच ज़रूरी है। टेस्ट रन के बाद ही टिकट बंद करें।',
                },
                {
                    titleEn: 'Low-Stock Spare Parts Escalation',
                    titleHi: 'कम स्टॉक पार्ट्स मँगवाना',
                    bodyEn: 'When a part hits its reorder threshold (marked Low), send an urgent purchase request below so the Owner can approve procurement before peak harvest.',
                    bodyHi: 'कोई पार्ट कम स्टॉक होने पर नीचे से तुरंत खरीद अनुरोध भेजें।',
                },
                {
                    titleEn: 'Tool Return Condition & Deposit Refund',
                    titleHi: 'औज़ार वापसी और जमा राशि',
                    bodyEn: 'Check blades, nozzles, and hoses on check-in. Late days automatically deduct from the ₹1,000 refundable deposit.',
                    bodyHi: 'वापसी पर ब्लेड, नोज़ल और पाइप जाँचें। देरी शुल्क अपने आप जमा राशि से कटता है।',
                },
            ],
            callbackTitleEn: 'Escalate Parts or Fleet Issue to Owner/Manager',
            callbackTitleHi: 'पार्ट्स या बड़ी खराबी की सूचना भेजें',
            callbackPlaceholderEn: 'e.g. Need 2 hydraulic filters urgently for MH-02',
            callbackPlaceholderHi: 'जैसे: MH-02 के लिए 2 हाइड्रोलिक फ़िल्टर तुरंत चाहिए',
            presets: [
                {
                    en: 'Urgent spare parts purchase approval needed',
                    hi: 'ज़रूरी स्पेयर पार्ट्स खरीद की अनुमति चाहिए',
                    urgency: 'urgent',
                },
                {
                    en: 'Machine requires workshop haul-in — notify manager',
                    hi: 'मशीन वर्कशॉप लानी पड़ेगी — प्रबंधक को बताएँ',
                    urgency: 'urgent',
                },
            ],
        },
        sarpanch: {
            titleEn: 'Sarpanch Village Support',
            titleHi: 'सरपंच ग्राम सहायता',
            subEn: 'Coordinate 10+ family group bookings, village bigha rules, and Khata.',
            subHi: '10+ परिवार समूह बुकिंग, गाँव बीघा नियम और खाता प्रबंधन।',
            actions: [
                {
                    href: '/bookings?section=group',
                    titleEn: 'Book for Village (Group Booking)',
                    titleHi: 'गाँव के लिए समूह बुकिंग',
                    descEn: 'Schedule 10+ families together to unlock approved village group rates.',
                    descHi: '10+ परिवारों की एक साथ बुकिंग करें।',
                    icon: Users,
                    primary: true,
                },
                {
                    href: '/billing',
                    titleEn: 'Village Khata & Dues',
                    titleHi: 'गाँव खाता और बकाया',
                    descEn: 'Review bills, UPI QRs, and payment receipts.',
                    descHi: 'बिल, UPI QR और रसीदें देखें।',
                    icon: BookOpenText,
                },
            ],
            guides: [
                {
                    titleEn: 'How Village Group Rates Work',
                    titleHi: 'समूह दर कैसे मिलती है',
                    bodyEn: 'Group discounts apply only after the hub manager approves the village group. Unlisted villages can always register under "Other" without blocking.',
                    bodyHi: 'प्रबंधक की स्वीकृति के बाद ही समूह छूट लागू होती है। नए गाँव "Other" से जुड़ सकते हैं।',
                },
            ],
            callbackTitleEn: 'Contact Indore Hub Manager',
            callbackTitleHi: 'इंदौर केंद्र प्रबंधक से संपर्क करें',
            callbackPlaceholderEn: 'e.g. 12 families ready for wheat harvesting next week',
            callbackPlaceholderHi: 'जैसे: अगले सप्ताह 12 परिवारों की गेहूँ कटाई के लिए मशीन चाहिए',
            presets: [{ en: 'Approve our village group discount rate', hi: 'हमारे गाँव की समूह छूट स्वीकृत करें' }],
        },
        manager: {
            titleEn: 'Manager Operations Guide',
            titleHi: 'प्रबंधक संचालन सहायता',
            subEn: 'Fair queue dispatch, Baarish Mode replanning, and jump-request workflow.',
            subHi: 'निष्पक्ष कतार, बारिश मोड री-प्लान और जंप अनुरोध नियम।',
            actions: [
                {
                    href: '/schedule?section=queue',
                    titleEn: 'Fair Queue & Dispatch',
                    titleHi: 'कतार और डिस्पैच',
                    descEn: `${summary.waiting_queue ?? 0} waiting booking(s) ready for assignment.`,
                    descHi: `${summary.waiting_queue ?? 0} बुकिंग असाइन करने के लिए कतार में हैं।`,
                    icon: CalendarClock,
                    primary: true,
                },
                {
                    href: '/baarish',
                    titleEn: 'Schedule Shift & Delays',
                    titleHi: 'देरी व समय बदलाव',
                    descEn: 'Preview shifting tasks by hours or days for a village, machine, or hub; nothing changes until approved.',
                    descHi: 'किसी गाँव, मशीन या सभी कार्यों को कुछ घंटे/दिन आगे बढ़ाएँ; स्वीकृति के बाद ही लागू होगा।',
                    icon: CloudRain,
                },
                {
                    href: '/voice?section=inbox',
                    titleEn: 'Unified Callback & Telegram Inbox',
                    titleHi: 'कॉल और टेलीग्राम इनबॉक्स',
                    descEn: `${summary.open_inbox ?? 0} open callback(s) waiting.`,
                    descHi: `${summary.open_inbox ?? 0} खुले कॉल अनुरोध।`,
                    icon: Headphones,
                },
            ],
            guides: [
                {
                    titleEn: 'Double-Booking & Override Rules',
                    titleHi: 'डबल-बुकिंग और ओवरराइड नियम',
                    bodyEn: 'Postgres exclusion constraints prevent double-booking any machine or operator. Managers can request a queue jump; only the Owner can approve overrides or change machine rates.',
                    bodyHi: 'कोई भी मशीन या ऑपरेटर डबल-बुक नहीं हो सकता। प्रबंधक जंप अनुरोध भेज सकते हैं; अंतिम स्वीकृति केवल मालिक देता है।',
                },
            ],
            callbackTitleEn: 'Log Internal Escalation Note',
            callbackTitleHi: 'आंतरिक सूचना दर्ज करें',
            callbackPlaceholderEn: 'e.g. Need owner approval for urgent jump request',
            callbackPlaceholderHi: 'जैसे: ज़रूरी जंप अनुरोध पर मालिक की स्वीकृति चाहिए',
            presets: [{ en: 'Flag urgent jump request for Owner review', hi: 'मालिक की समीक्षा के लिए ज़रूरी जंप अनुरोध' }],
        },
        owner: {
            titleEn: 'Owner Control & Audit Guide',
            titleHi: 'मालिक नियंत्रण और ऑडिट सहायता',
            subEn: 'Rates, queue overrides, Khata adjustments, and financial exports.',
            subHi: 'दरें, कतार ओवरराइड, खाता समायोजन और वित्तीय रिपोर्ट।',
            actions: [
                {
                    href: '/dashboard',
                    titleEn: 'Owner Financial Dashboard',
                    titleHi: 'वित्तीय डैशबोर्ड',
                    descEn: 'Income vs machine costs, dues aging, subsidies, and CSV export.',
                    descHi: 'आय, मशीन खर्च, बकाया और CSV निर्यात।',
                    icon: ShieldCheck,
                    primary: true,
                },
                {
                    href: '/schedule?section=jumps',
                    titleEn: 'Pending Jump Requests & Overrides',
                    titleHi: 'जंप अनुरोध और ओवरराइड',
                    descEn: `${summary.waiting_queue ?? 0} queued booking(s) · approve or reject manager jumps.`,
                    descHi: `${summary.waiting_queue ?? 0} कतार में बुकिंग · जंप अनुरोध स्वीकृत/अस्वीकृत करें।`,
                    icon: CalendarClock,
                },
            ],
            guides: [
                {
                    titleEn: 'Immutable Audit Trail & Sent Bills',
                    titleHi: 'ऑडिट लॉग और भेजे गए बिल',
                    bodyEn: 'Every manual override logs who, when, why, and the previous value. Sent Khata bills are corrected via signed adjustment lines only.',
                    bodyHi: 'हर मैनुअल बदलाव का पूरा रिकॉर्ड ऑडिट लॉग में सुरक्षित रहता है।',
                },
            ],
            callbackTitleEn: 'Post Hub Operations Note',
            callbackTitleHi: 'केंद्र संचालन नोट दर्ज करें',
            callbackPlaceholderEn: 'e.g. Follow up on unpaid Khata accounts today',
            callbackPlaceholderHi: 'जैसे: आज बकाया खातों पर फॉलो-अप करें',
            presets: [
                { en: 'Schedule weekly fleet & Khata review with manager', hi: 'प्रबंधक के साथ साप्ताहिक समीक्षा तय करें' },
            ],
        },
    };

    const cfg = roleMeta[role] ?? roleMeta.farmer;

    return (
        <AgriShell
            title={lang === 'hi' ? cfg.titleHi : cfg.titleEn}
            subtitle={lang === 'hi' ? cfg.subHi : cfg.subEn}
            lang={lang}
            onLangChange={setLang}
        >
            <div className="space-y-6">
                {/* Role-specific Quick Actions */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {cfg.actions.map((act) => {
                        const Icon = act.icon;
                        return (
                            <Link key={act.href} href={act.href} className="block">
                                <Card
                                    className={
                                        act.primary
                                            ? 'h-full border-2 border-teal bg-mustard/20 transition-colors hover:bg-mustard/30'
                                            : 'h-full transition-colors hover:border-teal'
                                    }
                                >
                                    <CardHeader className="pb-2">
                                        <CardTitle className="flex items-center justify-between gap-2 text-lg text-teal">
                                            <span className="flex items-center gap-2.5">
                                                <Icon className="size-5 shrink-0" />
                                                <span>{lang === 'hi' ? act.titleHi : act.titleEn}</span>
                                            </span>
                                            <ArrowRight className="size-4 shrink-0" />
                                        </CardTitle>
                                    </CardHeader>
                                    <CardContent className="text-base text-muted-foreground">
                                        {lang === 'hi' ? act.descHi : act.descEn}
                                    </CardContent>
                                </Card>
                            </Link>
                        );
                    })}
                </div>

                {/* Role-specific Practical Guide */}
                <Card>
                    <CardHeader>
                        <CardTitle className="text-lg">
                            {lang === 'hi' ? 'उपयोगी जानकारी और नियम' : 'Quick Reference Guide'}
                        </CardTitle>
                        <CardDescription>
                            {lang === 'hi'
                                ? 'आपकी भूमिका के लिए ज़रूरी जानकारी'
                                : 'Tailored to your daily workflow at Dharti Agri Rentals'}
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="divide-y divide-sage/60 pt-0">
                        {cfg.guides.map((g) => (
                            <div key={g.titleEn} className="py-4 first:pt-2 last:pb-0">
                                <h3 className="font-bold text-teal">{lang === 'hi' ? g.titleHi : g.titleEn}</h3>
                                <p className="mt-1 text-base text-muted-foreground">
                                    {lang === 'hi' ? g.bodyHi : g.bodyEn}
                                </p>
                            </div>
                        ))}
                    </CardContent>
                </Card>

                {/* 1-Tap Hub Callback / Escalation */}
                <Card>
                    <CardHeader>
                        <CardTitle className="flex items-center justify-between gap-2 text-lg">
                            <span className="flex items-center gap-2">
                                <PhoneCall className="size-5 text-leaf" />
                                <span>{lang === 'hi' ? cfg.callbackTitleHi : cfg.callbackTitleEn}</span>
                            </span>
                            <StatusMark tone="done">{hub_phone}</StatusMark>
                        </CardTitle>
                        <CardDescription>
                            {lang === 'hi'
                                ? 'एक टैप में संदेश भेजें या नीचे अपनी समस्या लिखें।'
                                : 'Tap a quick button or write a short note — it lands straight in the Indore Hub inbox.'}
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
                            {cfg.presets.map((p) => (
                                <Button
                                    key={p.en}
                                    type="button"
                                    variant={p.urgency === 'urgent' ? 'default' : 'outline'}
                                    disabled={sending}
                                    onClick={(e) => handleCallback(e, p.en, p.urgency ?? 'normal')}
                                    className={
                                        p.urgency === 'urgent'
                                            ? 'h-auto min-h-12 bg-cherry px-4 py-2.5 text-left font-bold whitespace-normal text-white hover:bg-cherry/90'
                                            : 'h-auto min-h-12 bg-card px-4 py-2.5 text-left font-semibold whitespace-normal'
                                    }
                                >
                                    {lang === 'hi' ? p.hi : p.en}
                                </Button>
                            ))}
                        </div>

                        <form onSubmit={(e) => handleCallback(e)} className="space-y-3">
                            <div className="space-y-1.5">
                                <Label htmlFor="help-message">
                                    {lang === 'hi' ? 'अपना संदेश लिखें' : 'Or write a short message'}
                                </Label>
                                <div className="flex flex-col gap-2 sm:flex-row">
                                    <Input
                                        id="help-message"
                                        value={message}
                                        onChange={(e) => setMessage(e.target.value)}
                                        placeholder={
                                            lang === 'hi' ? cfg.callbackPlaceholderHi : cfg.callbackPlaceholderEn
                                        }
                                        className="min-h-12 bg-white"
                                        required
                                    />
                                    <Button
                                        type="submit"
                                        size="lg"
                                        disabled={sending || !message.trim()}
                                        className="min-h-12 bg-mustard px-6 font-bold text-teal hover:bg-mustard/90"
                                    >
                                        <Send className="size-4" />
                                        <span>{lang === 'hi' ? 'भेजें' : 'Send Request'}</span>
                                    </Button>
                                </div>
                            </div>
                        </form>
                    </CardContent>
                </Card>
            </div>
        </AgriShell>
    );
}
