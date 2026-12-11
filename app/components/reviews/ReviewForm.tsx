import { Stack } from "../ui/Stack";
import { Text } from "../ui/Text";
import { Checkbox, Select, TextField } from "@shopify/polaris";
import { StarRating } from "./StarRating";
import styles from "./review-form.module.css";

export interface ReviewFormValues {
  productId: string;
  rating: number;
  title: string;
  content: string;
  reviewerName: string;
  reviewerEmail: string;
  reviewerLocation: string;
  featured: boolean;
}

export type ReviewFormErrors = Partial<Record<keyof ReviewFormValues, string>>;

interface ReviewFormProps {
  mode: "create" | "edit";
  /** Edit mode only: whether the review being edited carries the Verified Buyer mark. */
  verifiedPurchase?: boolean;
  products: Array<{ id: string; name: string }>;
  values: ReviewFormValues;
  onChange: <K extends keyof ReviewFormValues>(key: K, value: ReviewFormValues[K]) => void;
  errors?: ReviewFormErrors;
  disabled?: boolean;
}

export function ReviewForm({ mode, verifiedPurchase, products, values, onChange, errors, disabled }: ReviewFormProps) {
  // A review's rating and reviewer name are the customer's own words, so they are fixed once
  // the review exists (see UpdateReviewInput in review.server.ts).
  const locked = mode === "edit";

  const productOptions = [
    { label: "Select a product", value: "" },
    ...products.map((product) => ({ label: product.name, value: product.id })),
  ];

  return (
    <Stack gap="base">
      <Select
        label="Product"
        options={productOptions}
        value={values.productId}
        onChange={(value) => onChange("productId", value)}
        error={errors?.productId}
        disabled={disabled || mode === "edit"}
        helpText={mode === "edit" ? "The product can't be changed after a review is created." : undefined}
      />

      <div className={styles.ratingField}>
        <Text as="p" variant="body">
          Rating
        </Text>
        {locked ? (
          <>
            <StarRating value={values.rating} size={26} />
            <p className={styles.helpText}>A customer&apos;s rating can&apos;t be changed.</p>
          </>
        ) : (
          <StarRating value={values.rating} onChange={(next) => onChange("rating", next)} size={26} />
        )}
        {errors?.rating ? (
          <p className={styles.inlineError}>
            {errors.rating}
          </p>
        ) : null}
      </div>

      <TextField
        label="Title"
        value={values.title}
        onChange={(value) => onChange("title", value)}
        autoComplete="off"
        placeholder="Optional"
        disabled={disabled}
      />

      <TextField
        label="Review content"
        value={values.content}
        onChange={(value) => onChange("content", value)}
        autoComplete="off"
        multiline={5}
        error={errors?.content}
        disabled={disabled}
      />

      <TextField
        label="Reviewer name"
        value={values.reviewerName}
        onChange={(value) => onChange("reviewerName", value)}
        autoComplete="off"
        error={errors?.reviewerName}
        disabled={disabled || locked}
        helpText={locked ? "The reviewer's name can't be changed." : undefined}
      />

      <TextField
        label="Reviewer email"
        type="email"
        value={values.reviewerEmail}
        onChange={(value) => onChange("reviewerEmail", value)}
        autoComplete="off"
        placeholder="Optional"
        disabled={disabled}
      />

      <TextField
        label="Reviewer location"
        value={values.reviewerLocation}
        onChange={(value) => onChange("reviewerLocation", value)}
        autoComplete="off"
        placeholder="Optional"
        disabled={disabled}
      />

      {/* Verified Buyer is never set by hand: only a review submitted through an order-linked
          review request earns it. A review added here is the store's own entry. */}
      <p className={styles.helpText}>
        {mode === "create"
          ? "Reviews you add here are shown without the Verified Buyer mark. Only reviews customers submit from an order's review request are verified."
          : verifiedPurchase
            ? "Shown with the Verified Buyer mark. This can't be changed."
            : "Not verified. Only reviews customers submit from an order's review request are verified."}
      </p>

      <Checkbox
        label="Featured"
        checked={values.featured}
        onChange={(value) => onChange("featured", value)}
        disabled={disabled}
      />
    </Stack>
  );
}
