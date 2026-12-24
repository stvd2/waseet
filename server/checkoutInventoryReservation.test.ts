import { describe, expect, it } from "vitest";

type Reservation = { requestId: string; qty: number; expiresAt: number; status: "reserved" | "confirmed" | "released" | "expired" };

class InventoryModel {
  onHand = 1;
  reserved = 0;
  reservations = new Map<string, Reservation>();

  reserve(requestId: string, qty: number, expiresAt: number) {
    if (this.reservations.has(requestId)) return "duplicate";
    if (this.onHand - this.reserved < qty) return "out_of_stock";
    this.reserved += qty;
    this.reservations.set(requestId, { requestId, qty, expiresAt, status: "reserved" });
    return "reserved";
  }

  confirm(requestId: string) {
    const reservation = this.reservations.get(requestId);
    if (!reservation || reservation.status !== "reserved") return false;
    this.onHand -= reservation.qty;
    this.reserved -= reservation.qty;
    reservation.status = "confirmed";
    return true;
  }

  release(requestId: string, status: "released" | "expired" = "released") {
    const reservation = this.reservations.get(requestId);
    if (!reservation || reservation.status !== "reserved") return false;
    this.reserved -= reservation.qty;
    reservation.status = status;
    return true;
  }

  expire(now: number) {
    let count = 0;
    for (const reservation of this.reservations.values()) {
      if (reservation.status === "reserved" && reservation.expiresAt <= now && this.release(reservation.requestId, "expired")) count++;
    }
    return count;
  }
}

describe("checkout inventory reservation contract", () => {
  it("allows only one of two concurrent reservations for the last unit", async () => {
    const inventory = new InventoryModel();
    const results = await Promise.all([
      Promise.resolve().then(() => inventory.reserve("a", 1, 100)),
      Promise.resolve().then(() => inventory.reserve("b", 1, 100)),
    ]);
    expect(results.sort()).toEqual(["out_of_stock", "reserved"]);
    expect(inventory.onHand).toBe(1);
    expect(inventory.reserved).toBe(1);
  });

  it("releases a reservation after payment failure without changing on_hand", () => {
    const inventory = new InventoryModel();
    expect(inventory.reserve("failed", 1, 100)).toBe("reserved");
    expect(inventory.release("failed")).toBe(true);
    expect(inventory).toMatchObject({ onHand: 1, reserved: 0 });
  });

  it("releases expired reservations", () => {
    const inventory = new InventoryModel();
    expect(inventory.reserve("expired", 1, 10)).toBe("reserved");
    expect(inventory.expire(10)).toBe(1);
    expect(inventory).toMatchObject({ onHand: 1, reserved: 0 });
  });

  it("confirms once and makes repeated confirmation a no-op", () => {
    const inventory = new InventoryModel();
    expect(inventory.reserve("confirmed", 1, 100)).toBe("reserved");
    expect(inventory.confirm("confirmed")).toBe(true);
    expect(inventory.confirm("confirmed")).toBe(false);
    expect(inventory).toMatchObject({ onHand: 0, reserved: 0 });
  });
});
