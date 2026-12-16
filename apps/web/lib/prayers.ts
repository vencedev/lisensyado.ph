export type DailyPrayer = {
  title: string;
  body: string;
  reference: string;
  sourceLabel: string;
  sourceUrl: string;
};

export const DAILY_PRAYERS: DailyPrayer[] = [
  {
    title: "Trust & Direction",
    body: "Trust in the LORD with all thine heart; and lean not unto thine own understanding. In all thy ways acknowledge him, and he shall direct thy paths.",
    reference: "Proverbs 3:5–6 (KJV)",
    sourceLabel: "BibleGateway",
    sourceUrl:
      "https://www.biblegateway.com/passage/?search=Proverbs+3%3A5-6&version=KJV",
  },
  {
    title: "Asking for Wisdom",
    body: "If any of you lack wisdom, let him ask of God, that giveth to all men liberally, and upbraideth not; and it shall be given him.",
    reference: "James 1:5 (KJV)",
    sourceLabel: "BibleGateway",
    sourceUrl:
      "https://www.biblegateway.com/passage/?search=James+1%3A5&version=KJV",
  },
  {
    title: "Peace Over Anxiety",
    body: "Be careful for nothing; but in every thing by prayer and supplication with thanksgiving let your requests be made known unto God. And the peace of God, which passeth all understanding, shall keep your hearts and minds through Christ Jesus.",
    reference: "Philippians 4:6–7 (KJV)",
    sourceLabel: "BibleGateway",
    sourceUrl:
      "https://www.biblegateway.com/passage/?search=Philippians+4%3A6-7&version=KJV",
  },
  {
    title: "Strength & Courage",
    body: "Have not I commanded thee? Be strong and of a good courage; be not afraid, neither be thou dismayed: for the LORD thy God is with thee whithersoever thou goest.",
    reference: "Joshua 1:9 (KJV)",
    sourceLabel: "BibleGateway",
    sourceUrl:
      "https://www.biblegateway.com/passage/?search=Joshua+1%3A9&version=KJV",
  },
  {
    title: "Reassurance & Support",
    body: "Fear thou not; for I am with thee: be not dismayed; for I am thy God: I will strengthen thee; yea, I will help thee; yea, I will uphold thee with the right hand of my righteousness.",
    reference: "Isaiah 41:10 (KJV)",
    sourceLabel: "BibleGateway",
    sourceUrl:
      "https://www.biblegateway.com/passage/?search=Isaiah+41%3A10&version=KJV",
  },
  {
    title: "Diligent Work & Study",
    body: "And whatsoever ye do, do it heartily, as to the Lord, and not unto men;",
    reference: "Colossians 3:23 (KJV)",
    sourceLabel: "BibleGateway",
    sourceUrl:
      "https://www.biblegateway.com/passage/?search=Colossians+3%3A23&version=KJV",
  },
  {
    title: "Guidance & Clarity",
    body: "Thy word is a lamp unto my feet, and a light unto my path.",
    reference: "Psalm 119:105 (KJV)",
    sourceLabel: "BibleGateway",
    sourceUrl:
      "https://www.biblegateway.com/passage/?search=Psalm+119%3A105&version=KJV",
  },
];

export function getPrayerOfTheDay(date = new Date()): DailyPrayer {
  const dayOfYear = Math.floor(
    (Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) -
      Date.UTC(date.getUTCFullYear(), 0, 0)) /
      86_400_000,
  );
  return DAILY_PRAYERS[dayOfYear % DAILY_PRAYERS.length] ?? DAILY_PRAYERS[0];
}

export function getLocalDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
