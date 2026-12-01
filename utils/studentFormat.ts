export const formatGenderLabel = (
  gender?: number | string | null,
  genderName?: string | null
): string => {
  const normalized =
    gender !== undefined && gender !== null ? String(gender).trim().toLowerCase() : "";
  if (normalized === "1" || normalized === "male") return "Male";
  if (normalized === "2" || normalized === "female") return "Female";
  if (normalized === "3" || normalized === "other") return "Other";
  if (genderName && String(genderName).trim()) return String(genderName).trim();
  return "—";
};
