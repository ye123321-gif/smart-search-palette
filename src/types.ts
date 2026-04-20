export interface Item {
  id: string;
  title: string;
  url: string;
  type: string;
  description: string;
  grade_min: number | null;
  grade_max: number | null;
  city: string;
  location: string;
  tags: string[];
}
