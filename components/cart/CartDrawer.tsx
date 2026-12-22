"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useCartStore } from "@/lib/store/cart";
import { formatPrice, getAssetPath } from "@/lib/utils";
import { siteConfig } from "@/config/site";
import { X, ShoppingBag, Plus, Minus, Trash2, ArrowRight, MessageCircle } from "lucide-react";
import { submitPublicForm } from "@/lib/forms/submit";
import { focusRing, pillCta, pillGhost } from "@/components/home/shared";
import "./cart.css";

export function CartDrawer() {
  const {
    items,
    isOpen,
    checkoutEnabled,
    closeCart,
    removeItem,
    updateQuantity,
    revalidatePrices,
    getSubtotal,
    getTotalSavings,
  } = useCartStore();

  const [waitlistEmail, setWaitlistEmail] = useState("");
  const [waitlistSuccess, setWaitlistSuccess] = useState(false);
  const [waitlistBusy, setWaitlistBusy] = useState(false);
  const [waitlistError, setWaitlistError] = useState(false);
  const [announcement, setAnnouncement] = useState("");

  const closeButton = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);

  // Focus moves into the bag when it opens and goes back to where it was when it closes. The page behind does not scroll.
  useEffect(() => {
    if (!isOpen) return;
    const before = document.activeElement as HTMLElement | null;
    closeButton.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
      before?.focus();
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      revalidatePrices();
    }
  }, [isOpen, revalidatePrices]);

  // Escape closes the drawer, and Tab stays inside it
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) {
        closeCart();
      }
      if (e.key !== "Tab" || !isOpen || !panel.current) return;
      const list = panel.current.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input");
      const first = list[0];
      const last = list[list.length - 1];
      const inside = panel.current.contains(document.activeElement);
      if (e.shiftKey && (!inside || document.activeElement === first)) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && (!inside || document.activeElement === last)) {
        e.preventDefault();
        first?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, closeCart]);

  if (!isOpen) return null;

  const subtotal = getSubtotal();
  const savings = getTotalSavings();
  // The same count as the bag badge in the header: units, not lines.
  const units = items.reduce((acc, i) => acc + i.quantity, 0);
  const canOrder = items.some((i) => i.available);

  const handleJoinWaitlist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!waitlistBusy && waitlistEmail && waitlistEmail.includes("@")) {
      setWaitlistBusy(true);
      setWaitlistError(false);
      const ok = await submitPublicForm("Waitlist", { email: waitlistEmail, pincode: "CART", source: "cart", consent: "yes" });
      setWaitlistBusy(false);
      if (ok) setWaitlistSuccess(true);
      else setWaitlistError(true);
    }
  };

  const whatsappMessage = encodeURIComponent(
    `Hello ${siteConfig.name}, I would like to place an order:\n\n${items
      .filter((i) => i.available)
      .map((i) => `• ${i.name} (${i.size}) x${i.quantity} = ₹${i.price * i.quantity}`)
      .join("\n")}\n\nTotal: ₹${subtotal}`
  );

  const qtyButton = `w-11 h-11 shrink-0 rounded-full border-[1.5px] border-ink/20 bg-white flex items-center justify-center hover:border-brand hover:text-brand ${focusRing}`;

  return (
    <div className="fixed inset-0 z-[200] flex justify-end">
      <div onClick={closeCart} className="gv-cart-scrim fixed inset-0 bg-ink/50" aria-hidden="true" />

      <div className="sr-only" aria-live="polite">
        {announcement}
      </div>

      <aside
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cart-title"
        className="gv-cart-panel relative w-full max-w-md bg-paper text-ink h-full flex flex-col z-10 sm:rounded-l-[28px] overflow-hidden"
      >
        <div className="px-6 py-5 border-b border-ink/15 flex items-center justify-between">
          <h2 id="cart-title" className="font-display font-semibold text-xl">
            Your bag <span className="text-ink-muted font-normal">({units})</span>
          </h2>
          <button
            ref={closeButton}
            type="button"
            onClick={closeCart}
            className={`w-11 h-11 rounded-full border-[1.5px] border-ink/20 bg-white flex items-center justify-center hover:border-brand hover:text-brand ${focusRing}`}
            aria-label="Close bag"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="px-4 sm:px-6 py-5 flex-1 overflow-y-auto overscroll-contain">
          {items.length === 0 ? (
            <div className="py-6 space-y-5">
              <div className="relative aspect-[16/10] w-full rounded-[24px] overflow-hidden bg-paper-deep gv-ring-soft">
                <Image
                  src={getAssetPath("/images/home-ai/products_shelf.png")}
                  alt="GLOW VAI matched skincare routine products"
                  fill
                  sizes="380px"
                  className="object-cover"
                />
              </div>
              <div className="space-y-1.5">
                <p className="font-display font-semibold text-2xl">Your bag is empty.</p>
                <p className="text-ink-muted">Add a product and it will show here.</p>
              </div>
              <Link
                href="/shop"
                onClick={closeCart}
                className={pillCta}
              >
                Browse the shop
                <ArrowRight className="w-5 h-5" aria-hidden="true" />
              </Link>
            </div>
          ) : (
            <ul className="space-y-4">
              {items.map((item) => (
                <li
                  key={item.id}
                  className={`p-3 rounded-[22px] border flex gap-3 sm:gap-4 ${item.available ? "border-brand/15 bg-white" : "border-ink/30 bg-paper-deep"}`}
                >
                  <div className="relative w-20 h-20 rounded-[16px] overflow-hidden bg-paper-deep shrink-0">
                    <Image src={item.image} alt="" fill sizes="80px" className="object-cover" />
                  </div>

                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold leading-snug line-clamp-2">{item.name}</p>
                        <p className="text-[13px] text-ink-muted">{item.size}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          removeItem(item.id);
                          setAnnouncement(`Removed ${item.name} from bag`);
                        }}
                        className={`w-11 h-11 -mt-2 -mr-2 shrink-0 rounded-full flex items-center justify-center text-ink-muted hover:text-ink ${focusRing}`}
                        aria-label={`Remove ${item.name}`}
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>

                    {!item.available ? (
                      <p className="text-[14px] font-semibold text-[#9B1C1C]">No longer available</p>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                        <div className="flex items-center gap-1" role="group" aria-label={`Quantity of ${item.name}`}>
                          <button
                            type="button"
                            onClick={() => {
                              updateQuantity(item.id, -1);
                              setAnnouncement(`Decreased quantity of ${item.name}`);
                            }}
                            className={qtyButton}
                            aria-label={`Decrease quantity of ${item.name}`}
                          >
                            <Minus className="w-4 h-4" aria-hidden="true" />
                          </button>
                          <span className="w-6 text-center font-semibold [font-feature-settings:'tnum']">{item.quantity}</span>
                          <button
                            type="button"
                            onClick={() => {
                              updateQuantity(item.id, 1);
                              setAnnouncement(`Increased quantity of ${item.name}`);
                            }}
                            className={qtyButton}
                            aria-label={`Increase quantity of ${item.name}`}
                          >
                            <Plus className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                        <div className="ml-auto text-right">
                          <p className="font-semibold">{formatPrice(item.price * item.quantity)}</p>
                          {item.mrp && item.mrp > item.price && (
                            <p className="text-[13px] text-ink-light line-through">{formatPrice(item.mrp * item.quantity)}</p>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {items.length > 0 && (
          <div className="max-h-[60%] overflow-y-auto overscroll-contain px-6 pt-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] border-t border-brand/15 bg-white space-y-4">
            <dl className="space-y-2 text-[15px]">
              <div className="flex justify-between">
                <dt className="text-ink-muted">Subtotal</dt>
                <dd className="font-semibold">{formatPrice(subtotal)}</dd>
              </div>
              {savings > 0 && (
                <div className="flex justify-between">
                  <dt className="text-ink-muted">You save</dt>
                  <dd className="font-semibold">− {formatPrice(savings)}</dd>
                </div>
              )}
              <div className="flex justify-between text-[13px] text-ink-light pt-2 border-t border-ink/15">
                <dt>Delivery charge</dt>
                <dd>Confirmed with your order</dd>
              </div>
            </dl>

            {checkoutEnabled ? (
              <button type="button" className={`${pillCta} w-full`}>
                Proceed to checkout
              </button>
            ) : (
              <div className="space-y-3">
                {canOrder && siteConfig.phone && siteConfig.phone.trim() !== "" && (
                  <a
                    href={`https://wa.me/${siteConfig.phone.replace(/[^0-9]/g, "")}?text=${whatsappMessage}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${pillCta} w-full`}
                  >
                    <MessageCircle className="w-5 h-5" aria-hidden="true" />
                    <span>Order on WhatsApp</span>
                  </a>
                )}

                <div className="border border-brand/15 rounded-[22px] p-4 space-y-3">
                  <p className="font-semibold">Online payment is coming soon.</p>
                  {waitlistSuccess ? (
                    <p role="status" className="text-ink-muted">Thanks. We will email you when online payment opens.</p>
                  ) : (
                    <form onSubmit={handleJoinWaitlist} className="flex flex-col sm:flex-row gap-2">
                      <label htmlFor="cart-waitlist" className="sr-only">
                        Email for the online payment waitlist
                      </label>
                      <input
                        id="cart-waitlist"
                        type="email"
                        required
                        placeholder="you@example.com"
                        value={waitlistEmail}
                        onChange={(e) => setWaitlistEmail(e.target.value)}
                        className="flex-1 min-h-[44px] px-4 rounded-full border-[1.5px] border-ink/30 text-[15px] focus:outline-none focus:border-brand focus:ring-[3px] focus:ring-brand/20"
                      />
                      <button type="submit" disabled={waitlistBusy} className={`${pillGhost} font-semibold disabled:opacity-60`}>
                        {waitlistBusy ? "Sending…" : "Notify me"}
                      </button>
                    </form>
                  )}
                  {waitlistError && !waitlistSuccess && (
                    <p role="alert" className="text-[14px] font-semibold text-[#9B1C1C]">
                      We could not save your email. Check your connection and try again.
                    </p>
                  )}
                </div>
              </div>
            )}

            <p className="text-[13px] text-ink-light text-center">Cosmetic skin insights, not medical advice.</p>
          </div>
        )}
      </aside>
    </div>
  );
}
