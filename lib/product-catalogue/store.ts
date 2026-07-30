import {
  ProductCatalogueRepository,
  resetProductCatalogueRepository,
} from "@/lib/product-catalogue/repository";
import { createSeedProductCatalogueState } from "@/lib/product-catalogue/seed";

let seededRepository: ProductCatalogueRepository | null = null;

export function getSeededProductCatalogueRepository() {
  if (!seededRepository) {
    seededRepository = resetProductCatalogueRepository(createSeedProductCatalogueState());
  }

  return seededRepository;
}

export function resetSeededProductCatalogueRepository() {
  seededRepository = resetProductCatalogueRepository(createSeedProductCatalogueState());
  return seededRepository;
}
