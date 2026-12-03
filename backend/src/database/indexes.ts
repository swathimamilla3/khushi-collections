import { AdminModel } from '../modules/admins/admin.js';
import { AttributeModel } from '../modules/catalogue/attribute.js';
import { CategoryModel } from '../modules/catalogue/category.model.js';
import { ProductModel, SkuModel, VariantModel } from '../modules/catalogue/product.model.js';

/** Creates missing indexes. Uniqueness rules depend on them. */
export async function ensureIndexes(): Promise<void> {
  const models = [AdminModel, AttributeModel, CategoryModel, ProductModel, SkuModel, VariantModel];
  for (const model of models) await model.createIndexes();
}
