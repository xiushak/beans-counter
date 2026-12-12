export type ChartConfig = {
  id: string;
  title: string;
  metric: "gross" | "net";
  period: "day" | "week" | "month" | "year";
  start: string;
  end: string;
  kind?: "bar" | "line";
  category?: string;
  card?: string;
};
