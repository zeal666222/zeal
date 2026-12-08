const DIRECTORY = "/consultants/";
const seededAvatars = new Set([
  "consultant-01-priya",
  "consultant-02-arjun",
  "consultant-03-ananya",
  "consultant-04-neha",
  "consultant-05-rhea",
  "consultant-06-karan",
  "consultant-07-sanjay",
  "consultant-08-meera",
  "consultant-09-lakshmi",
  "consultant-10-vidya",
  "consultant-11-sophia",
  "consultant-12-emma",
  "consultant-13-isabella",
  "consultant-14-yuki",
  "consultant-15-carlos",
  "consultant-16-luna",
  "consultant-17-alexander",
  "consultant-18-devika",
  "consultant-19-tara",
  "consultant-20-pratap",
  "consultant-21-hans",
  "consultant-22-maria",
  "consultant-23-fatima",
  "consultant-24-chloe",
  "consultant-25-amara",
  "consultant-26-isabel",
  "consultant-27-priya-thai",
  "consultant-28-rohan",
  "consultant-29-kavita",
  "consultant-30-deepak",
  "consultant-31-zara",
  "consultant-32-aisha",
  "consultant-33-vikram",
  "consultant-34-nisha",
  "consultant-35-arvind",
  "consultant-36-maya",
  "consultant-37-suki",
  "consultant-38-kwame",
]);

export function getSeededAvatarThumbnail(src: string): string | undefined {
  if (!src.startsWith(DIRECTORY) || !src.endsWith(".png")) return;
  const name = src.slice(DIRECTORY.length, -".png".length);
  if (seededAvatars.has(name)) return `${DIRECTORY}${name}-192.webp`;
}
