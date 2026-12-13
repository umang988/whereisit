export interface CategoryDto {
  id: string;
  slug: string;
  name: string;
  parentSlug: string | null;
  /** Other words people use for this category, including Hindi and Hinglish terms. */
  synonyms: string[];
}

/** A category named on something else, such as a request. */
export interface CategoryRefDto {
  id: string;
  slug: string;
  name: string;
}
