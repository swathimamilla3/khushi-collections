/** The pages that are loaded when first opened, so that waiting for their code is not part of a test. */
import.meta.glob(['../src/pages/*Page.tsx', '../src/{operations,store}/*.tsx'], { eager: true });
