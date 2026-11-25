import { createMemoryLedgerStore } from "../../src/testing/memory-store.js";
import { ledgerContract } from "../contract/ledger.contract.js";
import { managementContract } from "../contract/management.contract.js";

ledgerContract("memoria", () => Promise.resolve({ store: createMemoryLedgerStore() }));

managementContract("memoria", () => Promise.resolve({ store: createMemoryLedgerStore() }));
