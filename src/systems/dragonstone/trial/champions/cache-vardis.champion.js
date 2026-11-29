class Node {
  constructor(key, value) {
    this.key = key;
    this.value = value;
    this.prev = null;
    this.next = null;
  }
}

/**
 * A least-recently-used cache: a hash map for O(1) lookup and a doubly
 * linked list for O(1) reordering. `head.next` is the most recently used
 * entry, `tail.prev` the least.
 */
export default function createCache(capacity) {
  const nodes = new Map();
  const head = new Node(null, null);
  const tail = new Node(null, null);
  head.next = tail;
  tail.prev = head;

  const unlink = (node) => {
    node.prev.next = node.next;
    node.next.prev = node.prev;
  };

  const pushFront = (node) => {
    node.next = head.next;
    node.prev = head;
    head.next.prev = node;
    head.next = node;
  };

  return {
    get(key) {
      const node = nodes.get(key);
      if (!node) return undefined;
      unlink(node);
      pushFront(node);
      return node.value;
    },

    set(key, value) {
      const existing = nodes.get(key);
      if (existing) {
        existing.value = value;
        return;
      }
      if (nodes.size >= capacity) {
        const oldest = tail.prev;
        unlink(oldest);
        nodes.delete(oldest.key);
      }
      const node = new Node(key, value);
      nodes.set(key, node);
      pushFront(node);
    },
  };
}
