import { NextRequest, NextResponse } from "next/server";
import { getNewsArticles } from "@/lib/news";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const category = searchParams.get("category") || "top";
  const query = (searchParams.get("q") || "").trim();

  const result = await getNewsArticles(category, query);
  return NextResponse.json(result);
}
