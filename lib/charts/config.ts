export type ChartConfig = {
  id: string;
  title: string;
  metric: "gross" | "net";
  period: "day" | "week" | "month" | "year";
  start: string;
  end: string;
  kind?: "bar" | "line" | "combo";
  category?: string;
  card?: string;
  cards?: "all" | string[];
  showTotal?: boolean;
  showSelectedTotal?: boolean;
  relative?: { count: number; unit: "day" | "week" | "month" | "year" };
};
