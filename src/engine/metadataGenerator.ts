import { MotionProject, PlatformSeoPackage, ViralMetadataReport } from '../types/motion';

function formatTimestamp(sec: number): string {
  const total = Math.max(0, Math.floor(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function enforceCommaTags(items: string[]): string {
  const cleaned = items
    .map((t) => t.replace(/#/g, '').replace(/,/g, ' ').trim())
    .filter(Boolean);
  return Array.from(new Set(cleaned)).join(', ');
}

function enforceSpaceHashtags(items: string[]): string {
  const cleaned = items
    .map((h) => {
      const bare = h.replace(/,/g, '').replace(/\s+/g, '').replace(/^#+/, '');
      return bare ? `#${bare}` : '';
    })
    .filter(Boolean);
  return Array.from(new Set(cleaned)).join(' ');
}

function detectCategory(text: string): { bn: string; en: string; reasonBn: string } {
  const lower = text.toLowerCase();
  if (/ডিম|মুরগি|ডিএনএ|বিজ্ঞান|প্রাণী|মহাকাশ|পৃথিবী|গবেষণা|ফিজিক্স|বায়োলজি/.test(lower)) {
    return {
      bn: 'বিজ্ঞান ও শিক্ষা',
      en: 'Science & Education',
      reasonBn: 'স্ক্রিপ্টে বৈজ্ঞানিক প্রমাণ, বিবর্তন/গবেষণা ও শিক্ষামূলক ব্যাখ্যার প্রাধান্য রয়েছে।',
    };
  }
  if (/টাকা|ব্যবসা|শেয়ার|বিনিয়োগ|মার্কেট|আয়|অর্থনীতি|ব্যাংক/.test(lower)) {
    return {
      bn: 'ব্যবসা ও অর্থনীতি',
      en: 'Finance & Business',
      reasonBn: 'আর্থিক বিশ্লেষণ, আয়-ব্যয় ও ব্যবসায়িক কৌশল নিয়ে আলোচনা করা হয়েছে।',
    };
  }
  if (/এআই|ai|প্রযুক্তি|কম্পিউটার|অ্যাপ|সফটওয়্যার|রোবট|ইন্টারনেট/.test(lower)) {
    return {
      bn: 'প্রযুক্তি ও ভবিষ্যৎ',
      en: 'Technology & Innovation',
      reasonBn: 'আধুনিক প্রযুক্তি, ডিজিটাল সিস্টেম ও ভবিষ্যতের উদ্ভাবন কেন্দ্রিক বিষয়বস্তু।',
    };
  }
  if (/ইতিহাস|যুদ্ধ|সভ্যতা|প্রাচীন|শতাব্দী|বাংলা|মুক্তিযুদ্ধ/.test(lower)) {
    return {
      bn: 'ইতিহাস ও সংস্কৃতি',
      en: 'History & Culture',
      reasonBn: 'ঐতিহাসিক ঘটনা, সময়রেখা ও সাংস্কৃতিক প্রেক্ষাপট তুলে ধরা হয়েছে।',
    };
  }
  if (/রহস্য|অজানা|সত্য|মিথ|গল্প|ধাঁধা|কেন/.test(lower)) {
    return {
      bn: 'রহস্য ও তথ্য',
      en: 'Facts & Mystery',
      reasonBn: 'কৌতূহল-উদ্দীপক প্রশ্ন, প্রচলিত মিথ ভাঙা ও চমকপ্রদ তথ্যের সমন্বয় রয়েছে।',
    };
  }
  return {
    bn: 'অনুপ্রেরণা ও জ্ঞান',
    en: 'Knowledge & Explainer',
    reasonBn: 'দর্শকদের কৌতূহল ধরে রেখে সহজ ভাষায় কার্যকর ধারণা ব্যাখ্যা করা হয়েছে।',
  };
}

function extractTopicKeywords(project: MotionProject): string[] {
  const combined = `${project.title} ${project.scenes.map((s) => s.voiceText).join(' ')}`;
  const stopWords = new Set([
    'নাকি', 'আগে', 'থেকে', 'থেকেই', 'করে', 'করুন', 'এবং', 'কিন্তু', 'হলো', 'ছিল', 'হয়', 'এই', 'সেই',
    'আরও', 'এখন', 'কি', 'কী', 'না', 'হ্যাঁ', 'একটি', 'একদম', 'প্রায়', 'দিয়ে', 'নিয়ে', 'বলে', 'বলছে',
    'তো', 'এটা', 'সেটা', 'আমাদের', 'তাই', 'আজ', 'বছর', 'মধ্যে', 'সাথে', 'তার', 'এর', 'ও', 'যে',
  ]);

  const rawWords = combined
    .replace(/[।?!,;:'"()[\]{}0-9০-৯]/g, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !stopWords.has(w));

  const freq = new Map<string, number>();
  for (const w of rawWords) {
    freq.set(w, (freq.get(w) || 0) + 1);
  }

  return Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([w]) => w);
}

export function generateViralMetadata(project: MotionProject): ViralMetadataReport {
  const allText = `${project.title} ${project.scenes.map((s) => s.voiceText).join(' ')}`;
  const category = detectCategory(allText);
  const keywords = extractTopicKeywords(project);
  const cleanTitle = project.title.replace(/[।?!]+$/, '').trim();
  const firstHook = project.scenes[0]?.voiceText || cleanTitle;
  const verdict = project.scenes[Math.max(0, project.scenes.length - 2)]?.voiceText || '';

  // Build YouTube Long chapters from actual scene start timestamps
  let cursor = 0;
  const chapterLines: string[] = [];
  project.scenes.forEach((sc) => {
    chapterLines.push(`${formatTimestamp(cursor)} ${sc.name}`);
    cursor += Math.max(0.5, sc.dur);
  });
  const chaptersBlock = chapterLines.join('\n');

  const baseTags = [
    cleanTitle,
    ...keywords.slice(0, 6),
    'Bangla Explainer',
    'Bangla Motion Graphics',
    'অজানা তথ্য',
    'বিজ্ঞান ও রহস্য',
    'Bangla Facts',
    'Educational Video',
  ];

  const baseHashtagTokens = [
    'BanglaFacts',
    'BanglaExplainer',
    'BanglaMotion',
    'KnowledgeBangla',
    'ScienceBangla',
    ...keywords.slice(0, 4).map((k) => k.replace(/[^a-zA-Z0-9\u0980-\u09FF]/g, '')),
  ];

  const packages: PlatformSeoPackage[] = [
    {
      platform: 'tiktok',
      platformLabel: 'TikTok',
      title: `${cleanTitle}? ৯৯% মানুষ ভুল উত্তর দেয়!`,
      description: `${firstHook}\n\nপুরো ব্যাখ্যাটি শেষ পর্যন্ত দেখুন — উত্তর জানলে চমকে যাবেন! আপনার মতামত কমেন্টে লিখুন।`,
      tags: enforceCommaTags([...baseTags, 'TikTok Bangla', 'Viral Bangla', 'ForYouPage']),
      hashtags: enforceSpaceHashtags([...baseHashtagTokens, 'TikTokBangla', 'BanglaViral', 'FYP']),
    },
    {
      platform: 'fb_short',
      platformLabel: 'Facebook Short (Reels)',
      title: `${cleanTitle} — আসল রহস্য জানুন ৬০ সেকেন্ডে!`,
      description: `${firstHook}\n\nভিডিওটি ভালো লাগলে লাইক ও শেয়ার করে বন্ধুদের চ্যালেঞ্জ দিন! নতুন ভিডিও পেতে পেজটি ফলো করে রাখুন।`,
      tags: enforceCommaTags([...baseTags, 'Facebook Reels Bangla', 'Reels Viral', 'Bangla Shorts']),
      hashtags: enforceSpaceHashtags([...baseHashtagTokens, 'FacebookReels', 'BanglaReels', 'ReelsBD']),
    },
    {
      platform: 'fb_long',
      platformLabel: 'Facebook Long',
      title: `${cleanTitle} | বিজ্ঞান ও তথ্যের সম্পূর্ণ বিশ্লেষণ`,
      description: `${firstHook}\n\nএই ভিডিওতে আমরা সহজ অ্যানিমেশন ও বাস্তব প্রমাণের মাধ্যমে দেখেছি:\n${verdict}\n\nআপনি আগে কোন উত্তরটি ঠিক ভাবতেন? কমেন্টে জানিয়ে দিন এবং প্রিয়জনদের সাথে শেয়ার করুন!`,
      tags: enforceCommaTags([...baseTags, 'Facebook Video Bangla', 'Bangla Documentary', 'Fact Check Bangla']),
      hashtags: enforceSpaceHashtags([...baseHashtagTokens, 'FacebookWatch', 'BanglaVideo', 'FactCheck']),
    },
    {
      platform: 'yt_short',
      platformLabel: 'YouTube Short',
      title: `${cleanTitle.slice(0, 38)}? আসল সত্য!`,
      description: `${firstHook}\n\nবিস্তারিত প্রমাণ দেখুন এই শর্টসে। চ্যানেলটি সাবস্ক্রাইব করে বেল আইকন অন রাখুন!`,
      tags: enforceCommaTags([...baseTags, 'YouTube Shorts Bangla', 'YT Shorts BD', 'Shorts']),
      hashtags: enforceSpaceHashtags(['Shorts', 'YouTubeShorts', ...baseHashtagTokens]),
    },
    {
      platform: 'yt_long',
      platformLabel: 'YouTube Long',
      title: `${cleanTitle} — প্রমাণে ভরপুর সম্পূর্ণ গল্প ও ব্যাখ্যা`,
      description: `${firstHook}\n\n${verdict}\n\nচ্যাপ্টারসমূহ (Chapters):\n${chaptersBlock}\n\nএমন আরও তথ্যবহুল ও ২.৫ডি মোশন গ্রাফিক্স এক্সপ্লেইনার ভিডিও দেখতে চ্যানেলটি সাবস্ক্রাইব করুন।`,
      tags: enforceCommaTags([...baseTags, 'YouTube Bangla', 'Bangla Infographic', 'Animation Explainer']),
      hashtags: enforceSpaceHashtags([...baseHashtagTokens, 'YouTubeBangla', 'ExplainerVideo']),
      chapters: chaptersBlock,
    },
  ];

  return {
    categoryBn: category.bn,
    categoryEn: category.en,
    reasonBn: category.reasonBn,
    packages,
  };
}
