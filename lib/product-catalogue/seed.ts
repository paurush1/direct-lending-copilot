import { ProductCatalogueRepository } from "@/lib/product-catalogue/repository";
import { ingestUnloanOfficialProductSource, unloanProductId } from "@/lib/product-catalogue/unloan-adapter";

const seededAt = "2026-07-29T00:00:00.000Z";

export function createSeedProductCatalogueRepository() {
  const repository = new ProductCatalogueRepository();
  ingestUnloanOfficialProductSource(repository, seededAt);
  repository.linkApplicationToCurrentProduct({
    applicationId: "APP-INTEGRATION-DEMO-001",
    productSourceProductId: unloanProductId,
    selectedAt: seededAt,
    selectedBy: "System",
    note: "Synthetic demo application linked to the exact reviewed Unloan product/rate version for operational product-fit context only.",
  });
  return repository;
}

export function createSeedProductCatalogueState() {
  return createSeedProductCatalogueRepository().getSnapshot();
}
