import { Router, type IRouter } from "express";
import { count, avg } from "drizzle-orm";
import { db, chefsTable, menuItemsTable, testimonialsTable } from "@workspace/db";
import { GetSiteSummaryResponse } from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/stats/summary", async (_req, res): Promise<void> => {
  const [chefsCount] = await db.select({ count: count() }).from(chefsTable);
  const [itemsCount] = await db.select({ count: count() }).from(menuItemsTable);
  const [testimonialsCount] = await db.select({ count: count() }).from(testimonialsTable);
  const [avgRating] = await db
    .select({ avg: avg(testimonialsTable.rating) })
    .from(testimonialsTable);

  const summary = {
    mealsDelivered: Number(itemsCount?.count ?? 0) * 10, // estimated meals per item
    chefsEmpowered: Number(chefsCount?.count ?? 0),
    happyCustomers: Number(testimonialsCount?.count ?? 0) * 100, // estimated customers per testimonial
    deliveryAreas: 35, // TODO: derive from addresses table when available
    avgRating: Math.round((Number(avgRating?.avg ?? 0) + Number.EPSILON) * 10) / 10,
    yearsOfService: 5, // TODO: derive from founded_at when available
  };

  res.json(GetSiteSummaryResponse.parse(summary));
});

export default router;
