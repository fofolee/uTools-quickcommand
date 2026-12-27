export const defaultCardAppearance = {
  preset: "classic",
  radius: 12,
  gap: 16,
  hidden: [],
};

export function activeCardAppearance(root) {
  return (
    root.previewCard ||
    (root.isVIP && root.profile.cardAppearance) ||
    defaultCardAppearance
  );
}
