"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Image from "next/image";
import { motion, AnimatePresence } from "framer-motion";
import {
  Minus,
  Plus,
  ShoppingCart,
  Eye,
  Star,
  ChevronUp,
  Heart,
} from "lucide-react";
import { useDispatch, useSelector } from "react-redux";
import {
  fetchProductBySlug,
  clearCurrentProduct,
} from "@/app/store/slice/productSlice";
import type { Product } from "@/app/store/slice/productSlice";
import type { RootState } from "@/app/store/rootReducer";
import type { AppDispatch } from "@/app/store/store";
import { useCart } from "@/app/utils/useCart";
import { FetchApi } from "@/app/api/FetchApi";
import ProductCard from "@/app/common/ProductCard";
import {
  addToWishlist,
  removeFromWishlist,
} from "@/app/store/slice/wishlistSlice";
import { openAuthModal } from "@/app/store/slice/authModalSlice";
import { useRouter } from "next/navigation";
import { useStoreNotification } from "@/app/common/StoreNotificationProvider";

interface ProductReview {
  _id: string;
  rating: number;
  comment?: string;
  createdAt?: string;
  user?: { name?: string } | string | null;
}

interface VariantViewState {
  variantId: string;
  imageIndex: number;
  quantity: number;
}

interface ProductSectionProps {
  slug: string;
}

function ProductSection({ slug }: ProductSectionProps) {
  const dispatch = useDispatch<AppDispatch>();
  const router = useRouter();
  const notify = useStoreNotification();
  const { addToCart } = useCart();
  const wishlist = useSelector((state: RootState) =>
    state.auth.isAuthenticated
      ? state.wishlist.wishlist
      : state.wishlist.guestWishlist,
  );
  const wishlistLoading = useSelector(
    (state: RootState) => state.wishlist.isMutating,
  );
  const { accessToken, isAuthenticated } = useSelector(
    (state: RootState) => state.auth,
  );

  const {
    currentProduct: product,
    isCurrentLoading: isLoading,
    currentError: error,
  } = useSelector((state: RootState) => state.products);

  const [selectedSizeByProduct, setSelectedSizeByProduct] = useState<
    Record<string, string>
  >({});
  const [variantViewState, setVariantViewState] =
    useState<VariantViewState | null>(null);
  const [viewerInfo, setViewerInfo] = useState<{
    slug: string;
    count: number;
  } | null>(null);
  const [viewerErrorSlug, setViewerErrorSlug] = useState<string | null>(null);
  const viewerIdRef = useRef<string | null>(null);
  const [relatedResult, setRelatedResult] = useState<{
    key: string;
    products: Product[];
    error: string | null;
  } | null>(null);
  const [reviewsResult, setReviewsResult] = useState<{
    productId: string;
    reviews: ProductReview[];
    error: string | null;
  } | null>(null);
  const [isReviewFormOpen, setIsReviewFormOpen] = useState(false);
  const [reviewRating, setReviewRating] = useState(0);
  const [reviewComment, setReviewComment] = useState("");
  const [isReviewSubmitting, setIsReviewSubmitting] = useState(false);
  const [reviewFormError, setReviewFormError] = useState<string | null>(null);

  const isFavorite = wishlist.some(
    (item) => item.product?._id === product?._id,
  );

  useEffect(() => {
    if (!slug) return;
    void dispatch(fetchProductBySlug(slug));
    return () => {
      dispatch(clearCurrentProduct());
    };
  }, [dispatch, slug]);

  const productId = product?._id;
  const categoryId = product?.category?._id;
  const relatedKey =
    productId && categoryId ? `${productId}:${categoryId}` : null;
  const currentRelatedResult =
    relatedResult?.key === relatedKey ? relatedResult : null;
  const relatedProducts = currentRelatedResult?.products ?? [];
  const relatedError = currentRelatedResult?.error ?? null;
  const relatedLoading = Boolean(relatedKey && !currentRelatedResult);
  const currentReviewsResult =
    reviewsResult?.productId === productId ? reviewsResult : null;
  const reviews = currentReviewsResult?.reviews ?? [];
  const reviewsError = currentReviewsResult?.error ?? null;
  const reviewsLoading = Boolean(productId && !currentReviewsResult);

  useEffect(() => {
    if (!productId || !categoryId) return;

    let active = true;
    const requestKey = `${productId}:${categoryId}`;

    const loadRelatedProducts = async () => {
      try {
        const response = await FetchApi<{
          data: { products: Product[] };
        }>({
          endpoint: `/products?category=${encodeURIComponent(categoryId)}&limit=8&sort=rating&order=desc`,
        });
        if (!Array.isArray(response.data?.products)) {
          throw new Error("The related products response was invalid");
        }

        if (active) {
          setRelatedResult({
            key: requestKey,
            products: response.data.products
              .filter((item) => item._id !== productId)
              .slice(0, 6),
            error: null,
          });
        }
      } catch (error) {
        if (active) {
          setRelatedResult({
            key: requestKey,
            products: [],
            error:
              error instanceof Error
                ? error.message
                : "Failed to load related products",
          });
        }
      }
    };

    void loadRelatedProducts();
    return () => {
      active = false;
    };
  }, [categoryId, productId]);

  useEffect(() => {
    if (!productId) return;

    let active = true;

    const loadReviews = async () => {
      try {
        const response = await FetchApi<{ data: ProductReview[] }>({
          endpoint: `/products/${encodeURIComponent(productId)}/reviews`,
        });
        if (!Array.isArray(response.data)) {
          throw new Error("The product reviews response was invalid");
        }
        if (active) {
          setReviewsResult({
            productId,
            reviews: response.data,
            error: null,
          });
        }
      } catch (error) {
        if (active) {
          setReviewsResult({
            productId,
            reviews: [],
            error:
              error instanceof Error ? error.message : "Failed to load reviews",
          });
        }
      }
    };

    void loadReviews();
    return () => {
      active = false;
    };
  }, [productId]);

  useEffect(() => {
    if (!slug) return;

    let active = true;
    if (!viewerIdRef.current) {
      viewerIdRef.current = crypto.randomUUID();
    }
    const visitorId = viewerIdRef.current;
    const endpoint = `/products/${encodeURIComponent(slug)}/viewers`;

    const refreshViewerCount = async () => {
      try {
        const response = await FetchApi<{ data: { count: number } }>({
          endpoint,
          method: "POST",
          body: { visitorId },
        });
        const count = response.data?.count;
        if (!Number.isSafeInteger(count) || count < 0) {
          throw new Error("The viewer count response was invalid");
        }
        if (active) {
          setViewerInfo({ slug, count });
          setViewerErrorSlug(null);
        }
      } catch {
        if (active) setViewerErrorSlug(slug);
      }
    };

    void refreshViewerCount();
    const heartbeat = window.setInterval(() => {
      void refreshViewerCount();
    }, 15_000);

    return () => {
      active = false;
      window.clearInterval(heartbeat);
    };
  }, [slug]);

  const selectedSize = product
    ? selectedSizeByProduct[product._id] ?? product.variants[0]?.size ?? ""
    : "";
  const activeVariantIndex = product
    ? product.variants.findIndex((variant) => variant.size === selectedSize)
    : -1;
  const activeVariant =
    product?.variants?.[activeVariantIndex < 0 ? 0 : activeVariantIndex];
  const currentVariantView =
    activeVariant && variantViewState?.variantId === activeVariant._id
      ? variantViewState
      : { variantId: activeVariant?._id ?? "", imageIndex: 0, quantity: 1 };
  const activeImageIndex = currentVariantView.imageIndex;
  const quantity = currentVariantView.quantity;

  const updateVariantView = (
    updates: Partial<Pick<VariantViewState, "imageIndex" | "quantity">>,
  ) => {
    setVariantViewState({
      ...currentVariantView,
      ...updates,
    });
  };

  const variantImages = useMemo<string[]>(() => {
    if (!product) return [];
    const fromVariant = activeVariant?.images ?? [];
    const fromProduct = product.images ?? [];
    return Array.from(new Set([...fromVariant, ...fromProduct]));
  }, [product, activeVariant]);

  const sizes = useMemo(() => {
    if (!product) return [];
    return Array.from(new Set(product.variants.map((v) => v.size)));
  }, [product]);

  const price = activeVariant?.price ?? 0;
  const salePrice =
    typeof activeVariant?.salePrice === "number" && activeVariant.salePrice > 0
      ? activeVariant.salePrice
      : price;

  const discountPercent =
    price > salePrice ? Math.round(((price - salePrice) / price) * 100) : 0;

  const stock = activeVariant?.stock ?? 0;
  const isOutOfStock = stock <= 0;
  const maxQuantity = Math.max(1, stock);

  const handleAddToCart = () => {
    if (!product || !activeVariant || isOutOfStock) return;
    void addToCart({
      productId: product._id,
      size: activeVariant.size,
      color: activeVariant.color,
      product,
      quantity: Math.min(quantity, maxQuantity),
    }).catch((error: unknown) => {
      notify({
        title: "Could not add to cart",
        message: error instanceof Error ? error.message : "Please try again.",
        kind: "error",
      });
    });
  };

  const handleWishlist = () => {
    if (!product) return;
    if (isFavorite) {
      void dispatch(removeFromWishlist(product._id))
        .unwrap()
        .catch((error: unknown) => {
          notify({
            title: "Could not update favourites",
            message: error instanceof Error ? error.message : "Please try again.",
            kind: "error",
          });
        });
    } else {
      void dispatch(addToWishlist(product))
        .unwrap()
        .catch((error: unknown) => {
          notify({
            title: "Could not update favourites",
            message: error instanceof Error ? error.message : "Please try again.",
            kind: "error",
          });
        });
    }
  };

  const handleBuyNow = () => {
    if (!product || !activeVariant || isOutOfStock) return;
    void addToCart({
      productId: product._id,
      size: activeVariant.size,
      color: activeVariant.color,
      product,
      quantity: Math.min(quantity, maxQuantity),
    })
      .then(() => router.push("/checkout"))
      .catch((error: unknown) => {
        notify({
          title: "Could not add to cart",
          message: error instanceof Error ? error.message : "Please try again.",
          kind: "error",
        });
      });
  };

  const handleOpenReviewForm = () => {
    if (!isAuthenticated) {
      dispatch(openAuthModal("login"));
      return;
    }
    setReviewFormError(null);
    setIsReviewFormOpen(true);
  };

  const handleReviewSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!productId) return;
    if (!isAuthenticated || !accessToken) {
      dispatch(openAuthModal("login"));
      return;
    }
    if (reviewRating < 1 || reviewRating > 5) {
      setReviewFormError("Choose a rating from 1 to 5 stars.");
      return;
    }

    setIsReviewSubmitting(true);
    setReviewFormError(null);
    try {
      await FetchApi<{ data: ProductReview }>({
        endpoint: `/products/${encodeURIComponent(productId)}/reviews`,
        method: "POST",
        token: accessToken,
        body: {
          rating: reviewRating,
          comment: reviewComment.trim(),
        },
      });
      setIsReviewFormOpen(false);
      setReviewRating(0);
      setReviewComment("");
      notify({
        title: "Review submitted",
        message: "Thanks for sharing your feedback. It will appear after approval.",
        kind: "success",
      });
    } catch (error) {
      setReviewFormError(
        error instanceof Error ? error.message : "Failed to submit your review",
      );
    } finally {
      setIsReviewSubmitting(false);
    }
  };

  const handleSelectSize = (size: string) => {
    if (!product) return;
    const idx = product.variants.findIndex((variant) => variant.size === size);
    if (idx < 0) return;
    const nextVariant = product.variants[idx];
    const variantStock = nextVariant?.stock ?? 0;
    if (variantStock <= 0) return;
    setSelectedSizeByProduct((current) => ({
      ...current,
      [product._id]: size,
    }));
    if (nextVariant) {
      setVariantViewState({
        variantId: nextVariant._id,
        imageIndex: 0,
        quantity: 1,
      });
    }
  };

  if (isLoading && !product) {
    return (
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 py-10 lg:grid-cols-2 lg:px-8">
        <div className="aspect-square animate-pulse rounded-lg bg-gray-200" />
        <div className="space-y-4">
          <div className="h-6 w-1/3 animate-pulse rounded bg-gray-200" />
          <div className="h-10 w-2/3 animate-pulse rounded bg-gray-200" />
          <div className="h-6 w-1/4 animate-pulse rounded bg-gray-200" />
          <div className="h-12 w-full animate-pulse rounded bg-gray-200" />
        </div>
      </div>
    );
  }

  if (error && !product) {
    return (
      <div className="py-24 text-center text-sm text-red-500">{error}</div>
    );
  }

  if (!product) {
    return (
      <div className="py-24 text-center text-gray-500">Product not found.</div>
    );
  }

  return (
    <section className="w-full bg-white">
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 py-8 sm:px-6 lg:grid-cols-2 lg:gap-12 lg:px-8 lg:py-12">
        <div className="flex flex-col gap-4">
          <div className="relative aspect-square w-full overflow-hidden rounded-lg bg-gray-50">
            <button
              type="button"
              onClick={handleWishlist}
              disabled={wishlistLoading}
              aria-label={
                isFavorite ? "Remove from wishlist" : "Add to wishlist"
              }
              className="absolute right-4 top-4 z-20 flex h-11 w-11 items-center justify-center rounded-full bg-white shadow-md transition hover:scale-105 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Heart
                size={21}
                className={`transition ${
                  isFavorite ? "fill-red-500 text-red-500" : "text-gray-700"
                }`}
              />
            </button>

            <AnimatePresence mode="wait">
              {variantImages[activeImageIndex] && (
                <motion.div
                  key={variantImages[activeImageIndex]}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.25 }}
                  className="absolute inset-0"
                >
                  <Image
                    src={variantImages[activeImageIndex]}
                    alt={product.name}
                    fill
                    sizes="(max-width: 1024px) 100vw, 50vw"
                    priority
                    className="object-cover"
                  />
                </motion.div>
              )}
            </AnimatePresence>
            {discountPercent > 0 && (
              <span className="absolute left-4 top-4 z-10 rounded-full bg-yellow-400 px-3 py-1 text-xs font-bold text-black">
                -{discountPercent}%
              </span>
            )}
            {isOutOfStock && (
              <span className="absolute right-4 top-20 z-10 rounded-full bg-red-600 px-3 py-1 text-xs font-bold text-white">
                OUT OF STOCK
              </span>
            )}
          </div>
          {variantImages.length > 1 && (
            <div className="flex justify-center gap-3 overflow-x-auto pb-1">
              {variantImages.map((img, index) => (
                <button
                  key={img + index}
                  type="button"
                  onClick={() => updateVariantView({ imageIndex: index })}
                  aria-label={`View image ${index + 1}`}
                  className={`relative h-20 w-20 shrink-0 overflow-hidden rounded-md border-2 border-gray-300 transition ${
                    activeImageIndex === index
                      ? "border-[#003B1F]"
                      : "border-transparent hover:border-gray-300"
                  }`}
                >
                  <Image
                    src={img}
                    alt={`${product.name} thumbnail ${index + 1}`}
                    fill
                    sizes="80px"
                    className="object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-2.5">
          <p className="text-sm text-gray-600">
            Type:{" "}
            <span className="font-medium text-gray-900">
              {product.category?.name ?? "Shirt"}
            </span>
          </p>

          <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl lg:text-4xl">
            {product.name}
          </h1>

          <div className="flex items-baseline gap-2">
            {discountPercent > 0 && (
              <span className="text-lg text-gray-400 line-through">
                Rs {price.toLocaleString()}.00
              </span>
            )}
            <span className="text-xl font-semibold text-red-600 sm:text-2xl">
              Rs {salePrice.toLocaleString()}.00
            </span>
          </div>

          <p className="text-sm text-gray-500">
            Tax included. <span className="underline">Shipping</span> calculated
            at checkout.
          </p>

          <div className="flex items-center gap-2 text-sm text-gray-700">
            <Eye size={18} className="text-gray-500" />
            <span aria-live="polite">
              {viewerInfo?.slug === slug ? (
                <>
                  <span className="font-semibold text-red-600">
                    {viewerInfo.count}
                  </span>{" "}
                  {viewerInfo.count === 1
                    ? "person is"
                    : "people are"}{" "}
                  viewing this right now
                </>
              ) : viewerErrorSlug === slug ? (
                "Live viewer count is unavailable."
              ) : (
                "Checking current viewers..."
              )}
            </span>
          </div>

          {isOutOfStock ? (
            <p className="text-sm font-semibold text-red-600">Out of stock</p>
          ) : stock <= 5 ? (
            <p className="text-sm font-semibold text-orange-600">
              Only {stock} left in stock
            </p>
          ) : null}

          {sizes.length > 0 && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <span className="text-sm font-medium text-gray-900">
                  SIZE: {selectedSize?.toUpperCase()}
                </span>
                <button
                  type="button"
                  className="text-sm text-blue-600 underline hover:text-blue-800"
                >
                  SIZE CHART
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {sizes.map((size) => {
                  const variantForSize = product.variants.find(
                    (v) => v.size === size,
                  );
                  const variantStock = variantForSize?.stock ?? 0;
                  const isDisabled = variantStock <= 0;
                  const isActive = selectedSize === size;

                  return (
                    <button
                      key={size}
                      type="button"
                      disabled={isDisabled}
                      onClick={() => handleSelectSize(size)}
                      className={`relative min-w-[48px] rounded border px-3 py-2 text-sm font-medium transition ${
                        isDisabled
                          ? "cursor-not-allowed border-gray-200 bg-gray-100 text-gray-400 line-through"
                          : isActive
                            ? "border-[#003B1F] bg-[#003B1F] text-white"
                            : "border-gray-300 bg-white text-gray-800 hover:border-gray-500"
                      }`}
                    >
                      {size.toUpperCase()}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-stretch gap-3">
            <div className="flex items-center rounded border border-gray-300">
              <button
                type="button"
                aria-label="Decrease quantity"
                disabled={isOutOfStock || quantity <= 1}
                onClick={() =>
                  updateVariantView({ quantity: Math.max(1, quantity - 1) })
                }
                className="px-4 py-3 text-gray-700 transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Minus size={16} />
              </button>
              <span className="min-w-[40px] text-center text-base font-medium">
                {quantity}
              </span>
              <button
                type="button"
                aria-label="Increase quantity"
                disabled={isOutOfStock || quantity >= maxQuantity}
                onClick={() =>
                  updateVariantView({
                    quantity: Math.min(maxQuantity, quantity + 1),
                  })
                }
                className="px-4 py-3 text-gray-700 transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Plus size={16} />
              </button>
            </div>

            <button
              type="button"
              onClick={handleAddToCart}
              disabled={isOutOfStock}
              className="flex flex-1 items-center cursor-pointer justify-center gap-2 rounded border border-gray-300 bg-white px-6 py-3 text-sm font-medium tracking-wide text-gray-800 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ShoppingCart size={18} />
              {isOutOfStock ? "OUT OF STOCK" : "ADD TO CART"}
            </button>
          </div>

          <button
            type="button"
            onClick={handleBuyNow}
            disabled={isOutOfStock}
            className="w-full rounded cursor-pointer bg-[#1a1a1a] px-6 py-3 text-sm font-medium tracking-wide text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isOutOfStock ? "OUT OF STOCK" : "BUY IT NOW"}
          </button>

          <div className="mt-2 space-y-2 border-t border-gray-100 pt-4 text-sm text-gray-700">
            <p>
              <span className="font-semibold underline">Material:</span> Premium
              Rayon Blend
            </p>
            <p>
              <span className="font-semibold underline">Fit:</span> Oversized
              Fit
            </p>
            {product.description && (
              <p className="pt-2 text-gray-600">{product.description}</p>
            )}
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 pb-10 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-start justify-between gap-4 border-t border-gray-100 pt-8">
          <div>
            <h2 className="text-2xl font-semibold text-gray-900">
              Customer Reviews
            </h2>
            <div className="mt-2 flex items-center gap-2">
              <div className="flex">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Star
                    key={i}
                    size={16}
                    className={
                      i < Math.round(product.rating)
                        ? "fill-yellow-400 text-yellow-400"
                        : "text-gray-300"
                    }
                  />
                ))}
              </div>
              <span className="text-sm text-gray-500">
                {product.rating.toFixed(1)} ({product.reviewCount}{" "}
                {product.reviewCount === 1 ? "review" : "reviews"})
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (isReviewFormOpen) {
                setIsReviewFormOpen(false);
                setReviewFormError(null);
              } else {
                handleOpenReviewForm();
              }
            }}
            className="rounded border border-gray-300 px-5 py-2 text-sm font-medium text-gray-800 transition hover:bg-gray-50"
          >
            {isReviewFormOpen ? "Cancel" : "Write a review"}
          </button>
        </div>

        {isReviewFormOpen && (
          <form
            onSubmit={handleReviewSubmit}
            className="mt-6 rounded-xl border border-gray-200 bg-white p-5"
          >
            <p className="text-sm text-gray-600">
              Reviews can be submitted by customers with a delivered order.
            </p>
            <div className="mt-4 flex items-center gap-1">
              {Array.from({ length: 5 }, (_, index) => {
                const rating = index + 1;
                return (
                  <button
                    key={rating}
                    type="button"
                    aria-label={`Rate ${rating} out of 5`}
                    aria-pressed={reviewRating === rating}
                    onClick={() => setReviewRating(rating)}
                    className="rounded p-1 transition hover:bg-yellow-50"
                  >
                    <Star
                      size={24}
                      className={
                        rating <= reviewRating
                          ? "fill-yellow-400 text-yellow-400"
                          : "text-gray-300"
                      }
                    />
                  </button>
                );
              })}
            </div>
            <label
              htmlFor="product-review-comment"
              className="mt-4 block text-sm font-medium text-gray-800"
            >
              Your review
            </label>
            <textarea
              id="product-review-comment"
              value={reviewComment}
              onChange={(event) => setReviewComment(event.target.value)}
              rows={4}
              className="mt-2 w-full rounded-lg border border-gray-300 p-3 text-sm text-gray-900 outline-none focus:border-[#003B1F]"
              placeholder="Share your thoughts about this product"
            />
            {reviewFormError && (
              <p role="alert" className="mt-3 text-sm text-red-600">
                {reviewFormError}
              </p>
            )}
            <button
              type="submit"
              disabled={isReviewSubmitting}
              className="mt-4 rounded bg-[#003B1F] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#00552D] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isReviewSubmitting ? "Submitting..." : "Submit review"}
            </button>
          </form>
        )}

        <div className="mt-6 space-y-4">
          {reviewsLoading ? (
            <p className="text-sm text-gray-500">Loading reviews...</p>
          ) : reviewsError ? (
            <p role="alert" className="text-sm text-red-600">
              Unable to load reviews: {reviewsError}
            </p>
          ) : reviews.length === 0 ? (
            <p className="text-sm text-gray-500">No approved reviews yet.</p>
          ) : (
            reviews.map((review) => (
              <article
                key={review._id}
                className="rounded-xl border border-gray-100 bg-white p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-gray-900">
                    {typeof review.user === "object" && review.user?.name
                      ? review.user.name
                      : "Customer"}
                  </p>
                  {review.createdAt && (
                    <time
                      dateTime={review.createdAt}
                      className="text-xs text-gray-500"
                    >
                      {new Date(review.createdAt).toLocaleDateString()}
                    </time>
                  )}
                </div>
                <div
                  className="mt-2 flex items-center gap-1"
                  aria-label={`${review.rating} out of 5 stars`}
                >
                  {Array.from({ length: 5 }, (_, index) => (
                    <Star
                      key={index}
                      size={14}
                      className={
                        index < review.rating
                          ? "fill-yellow-400 text-yellow-400"
                          : "text-gray-300"
                      }
                    />
                  ))}
                </div>
                {review.comment && (
                  <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-gray-700">
                    {review.comment}
                  </p>
                )}
              </article>
            ))
          )}
        </div>
      </div>

      <section
        aria-labelledby="related-products-heading"
        className="mx-auto max-w-7xl px-4 pb-12 sm:px-6 lg:px-8"
      >
        <h2
          id="related-products-heading"
          className="mb-6 text-2xl font-semibold text-gray-900"
        >
          Related Products
        </h2>
        {relatedLoading ? (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 lg:gap-6">
            {Array.from({ length: 4 }, (_, index) => (
              <div key={index} className="animate-pulse bg-white">
                <div className="aspect-[4/5] w-full bg-gray-200" />
                <div className="space-y-3 p-4">
                  <div className="h-5 w-full rounded bg-gray-200" />
                  <div className="mx-auto h-5 w-1/2 rounded bg-gray-200" />
                </div>
              </div>
            ))}
          </div>
        ) : relatedError ? (
          <p role="alert" className="text-sm text-red-600">
            Unable to load related products: {relatedError}
          </p>
        ) : relatedProducts.length > 0 ? (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 lg:gap-6">
            {relatedProducts.map((relatedProduct) => (
              <ProductCard
                key={relatedProduct._id}
                product={relatedProduct}
                onAddToCart={addToCart}
              />
            ))}
          </div>
        ) : null}
      </section>

      <button
        type="button"
        aria-label="Scroll to top"
        onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        className="fixed bottom-6 right-6 z-40 flex h-12 w-12 items-center justify-center rounded-full border border-gray-300 bg-white shadow-lg transition hover:bg-gray-50"
      >
        <ChevronUp size={20} />
      </button>
    </section>
  );
}

export default ProductSection;
