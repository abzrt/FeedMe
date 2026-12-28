import React from "react";
import FeedMeClient from "@/components/FeedMeClient";
import { getNewsArticles } from "@/lib/news";

export const revalidate = 300;

export default async function HomePage() {
  const { articles } = await getNewsArticles("top");
  return <FeedMeClient initialArticles={articles} />;
}
