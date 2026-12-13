export interface CategoryDto {
  id: string;
  slug: string;
  name: string;
  parentSlug: string | null;
  /** Other words people use for this category, including Hindi and Hinglish terms. */
  synonyms: string[];
}
