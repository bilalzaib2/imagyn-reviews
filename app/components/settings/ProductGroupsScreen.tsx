// Product groups, rebuilt on Polaris web components.
//
// WHAT CHANGED
//
//  1. "Delete group" submitted immediately. It is the one destructive action on the screen and
//     it had no confirmation at all — one stray click unlinked every product in a group. It now
//     goes through an s-modal that names the group and says what happens to its products
//     (nothing, beyond being ungrouped — deleteProductGroup sets productGroupId to null, which
//     is why Product's relation is onDelete: SetNull).
//  2. `isBusy` was computed from the create form's fetcher alone, so while a rename or a
//     product move was in flight every other control on the screen stayed live. Each group now
//     watches its own submission.
//  3. A group with no products in it said "No products in this group yet" and left it there. A
//     group with no products shares no reviews, so it says that — and offers the control that
//     fixes it.
//  4. The screen never said what grouping actually does to reviews. One line now does, at the
//     top, because it is the only reason to use the feature.
//
// WHAT DID NOT CHANGE
//
// Five intents — create, rename, delete, addProduct, removeProduct — posted as `intent` (not
// `_intent`, which this action does not read), with the same field names.
import { useEffect, useState } from "react";
import { useFetcher, useLoaderData } from "react-router";

import { BackLink } from "../ui/BackLink";
import { showToast } from "../ui/toast";
import { useOverlay } from "../ui/useOverlay";
import type { ProductGroupRecord, UngroupedProduct } from "../../services/productGroup.server";
import styles from "../../styles/app.settings-form.next.module.css";

const DELETE_MODAL = "product-groups-delete-modal";

/** Exactly what app/routes/app.settings.productGroups.tsx's loader returns. */
export interface ProductGroupsScreenData {
  groups: ProductGroupRecord[];
  ungroupedProducts: UngroupedProduct[];
}

type GroupsActionData = { ok: boolean; error?: string; message?: string };

export function ProductGroupsScreen() {
  const { groups, ungroupedProducts } = useLoaderData() as ProductGroupsScreenData;

  const createFetcher = useFetcher<GroupsActionData>();
  const deleteFetcher = useFetcher<GroupsActionData>();

  const [newName, setNewName] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<ProductGroupRecord | null>(null);
  const deleteModal = useOverlay(DELETE_MODAL);

  const creating = createFetcher.state !== "idle";
  const deleting = deleteFetcher.state !== "idle";

  useEffect(() => {
    if (!createFetcher.data) return;

    if (createFetcher.data.ok) {
      showToast(createFetcher.data.message || "Group created.");
      setNewName("");
    } else {
      showToast(createFetcher.data.error || "That did not work.", { isError: true });
    }
  }, [createFetcher.data]);

  useEffect(() => {
    if (!deleteFetcher.data) return;

    if (deleteFetcher.data.ok) {
      showToast(deleteFetcher.data.message || "Group deleted.");
      deleteModal.hide();
      setDeleteTarget(null);
    } else {
      showToast(deleteFetcher.data.error || "That did not work.", { isError: true });
    }
  }, [deleteFetcher.data, deleteModal]);

  const create = () => {
    const formData = new FormData();
    formData.set("intent", "create");
    formData.set("name", newName);
    createFetcher.submit(formData, { method: "post" });
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    const formData = new FormData();
    formData.set("intent", "delete");
    formData.set("groupId", deleteTarget.id);
    deleteFetcher.submit(formData, { method: "post" });
  };

  return (
    <s-page heading="Product groups" inlineSize="large">
      <div className={styles.pageTop}>
        <BackLink to="/app/settings" label="Settings" />
      </div>

      <div className={styles.pageIntro}>
        <s-paragraph color="subdued">
          Some products are really the same item — one Shopify product per colour or size. Group
          them and a review left on any one of them shows on all of them, so a new colour starts
          with the reviews the item already has instead of none.
        </s-paragraph>
      </div>

      <s-section heading="Start a group">
        <div className={styles.row}>
          <div className={styles.rowField}>
            <s-text-field
              label="Group name"
              placeholder="e.g. Classic Tee"
              value={newName}
              onInput={(event) => setNewName((event.target as HTMLInputElement).value)}
            />
          </div>
          <s-button
            variant="primary"
            onClick={create}
            {...(creating || !newName.trim() ? { disabled: true } : {})}
          >
            {creating ? "Creating…" : "Create group"}
          </s-button>
        </div>
      </s-section>

      <s-section heading={groups.length === 1 ? "1 group" : `${groups.length} groups`}>
        {groups.length === 0 ? (
          <div className={styles.emptyState}>
            <h3 className={styles.emptyTitle}>Nothing grouped yet</h3>
            <p className={styles.emptyBody}>
              Create a group above, then add the products that should share their reviews.
            </p>
          </div>
        ) : (
          <ul className={styles.groupList}>
            {groups.map((group) => (
              <GroupRow
                key={group.id}
                group={group}
                ungroupedProducts={ungroupedProducts}
                onRequestDelete={() => {
                  setDeleteTarget(group);
                  deleteModal.show();
                }}
              />
            ))}
          </ul>
        )}
      </s-section>

      {/* The one destructive action on the screen, which previously had no confirmation at
          all. It names the group and says what happens to its products. */}
      <s-modal id={DELETE_MODAL} heading="Delete this group?">
        <s-paragraph>
          {deleteTarget
            ? deleteTarget.products.length === 0
              ? `“${deleteTarget.name}” has no products in it, so nothing else changes.`
              : `The ${deleteTarget.products.length} product${
                  deleteTarget.products.length === 1 ? "" : "s"
                } in “${deleteTarget.name}” stop sharing reviews with each other. The products themselves, and every review on them, are untouched.`
            : ""}
        </s-paragraph>
        <div className={styles.modalActions}>
          <s-button variant="secondary" onClick={() => deleteModal.hide()}>
            Keep the group
          </s-button>
          <s-button
            variant="primary"
            tone="critical"
            {...(deleting ? { disabled: true } : {})}
            onClick={confirmDelete}
          >
            {deleting ? "Deleting…" : "Delete group"}
          </s-button>
        </div>
      </s-modal>
    </s-page>
  );
}

/**
 * One group.
 *
 * Its own component because each group owns its own in-flight state: the legacy screen computed
 * one `isBusy` from the create form's fetcher, so a rename in one group disabled nothing while
 * every other control stayed live.
 */
function GroupRow({
  group,
  ungroupedProducts,
  onRequestDelete,
}: {
  group: ProductGroupRecord;
  ungroupedProducts: UngroupedProduct[];
  onRequestDelete: () => void;
}) {
  const renameFetcher = useFetcher<GroupsActionData>();
  const memberFetcher = useFetcher<GroupsActionData>();

  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(group.name);
  const [addProductId, setAddProductId] = useState("");

  const busy = renameFetcher.state !== "idle" || memberFetcher.state !== "idle";

  useEffect(() => {
    if (!renameFetcher.data) return;

    if (renameFetcher.data.ok) {
      showToast(renameFetcher.data.message || "Group renamed.");
      setRenaming(false);
    } else {
      showToast(renameFetcher.data.error || "That did not work.", { isError: true });
    }
  }, [renameFetcher.data]);

  useEffect(() => {
    if (!memberFetcher.data) return;

    if (memberFetcher.data.ok) {
      showToast(memberFetcher.data.message || "Saved.");
      setAddProductId("");
    } else {
      showToast(memberFetcher.data.error || "That did not work.", { isError: true });
    }
  }, [memberFetcher.data]);

  const rename = () => {
    const formData = new FormData();
    formData.set("intent", "rename");
    formData.set("groupId", group.id);
    formData.set("name", name);
    renameFetcher.submit(formData, { method: "post" });
  };

  const addProduct = () => {
    const formData = new FormData();
    formData.set("intent", "addProduct");
    formData.set("groupId", group.id);
    formData.set("productId", addProductId);
    memberFetcher.submit(formData, { method: "post" });
  };

  const removeProduct = (productId: string) => {
    const formData = new FormData();
    formData.set("intent", "removeProduct");
    formData.set("productId", productId);
    memberFetcher.submit(formData, { method: "post" });
  };

  return (
    <li className={styles.groupItem}>
      <div className={styles.groupHead}>
        {renaming ? (
          <div className={styles.row}>
            <div className={styles.rowField}>
              <s-text-field
                label="Group name"
                value={name}
                onInput={(event) => setName((event.target as HTMLInputElement).value)}
              />
            </div>
            <s-button variant="primary" onClick={rename} {...(busy || !name.trim() ? { disabled: true } : {})}>
              Save name
            </s-button>
            <s-button
              variant="secondary"
              onClick={() => {
                setName(group.name);
                setRenaming(false);
              }}
            >
              Cancel
            </s-button>
          </div>
        ) : (
          <>
            <span className={styles.groupName}>{group.name}</span>
            <div className={styles.recordActions}>
              <s-button variant="secondary" onClick={() => setRenaming(true)} {...(busy ? { disabled: true } : {})}>
                Rename
              </s-button>
              <s-button
                variant="secondary"
                tone="critical"
                onClick={onRequestDelete}
                {...(busy ? { disabled: true } : {})}
              >
                Delete
              </s-button>
            </div>
          </>
        )}
      </div>

      {group.products.length === 0 ? (
        // A group with no products shares no reviews. Saying that, rather than "no products
        // yet", is the difference between a label and an explanation.
        <p className={styles.groupNote}>
          Nothing in this group yet, so no reviews are being shared. Add at least two products.
        </p>
      ) : (
        <>
          {group.products.length === 1 ? (
            <p className={styles.groupNote}>
              One product on its own shares reviews with nothing. Add another to this group.
            </p>
          ) : null}
          <ul className={styles.memberList}>
            {group.products.map((product) => (
              <li key={product.id} className={styles.memberItem}>
                <span className={styles.memberName}>{product.name}</span>
                <s-button
                  variant="secondary"
                  onClick={() => removeProduct(product.id)}
                  {...(busy ? { disabled: true } : {})}
                >
                  Remove
                </s-button>
              </li>
            ))}
          </ul>
        </>
      )}

      {ungroupedProducts.length > 0 ? (
        <div className={styles.row}>
          <div className={styles.rowField}>
            <s-select
              label={`Add a product to ${group.name}`}
              value={addProductId}
              onChange={(event) => setAddProductId((event.target as HTMLSelectElement).value)}
            >
              <s-option value="">Choose a product…</s-option>
              {ungroupedProducts.map((product) => (
                <s-option key={product.id} value={product.id}>
                  {product.name}
                </s-option>
              ))}
            </s-select>
          </div>
          <s-button
            variant="secondary"
            onClick={addProduct}
            {...(busy || !addProductId ? { disabled: true } : {})}
          >
            Add
          </s-button>
        </div>
      ) : (
        // Not an empty select: with nothing left to group, a select offering only "Choose a
        // product…" is a control that cannot do anything.
        <p className={styles.groupNote}>Every synced product already belongs to a group.</p>
      )}
    </li>
  );
}
