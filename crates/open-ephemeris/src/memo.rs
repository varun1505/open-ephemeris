//! Tiny fixed-size cache for hot pure functions.

use std::cell::RefCell;
use std::thread::LocalKey;

/// A ring of the last `size` results, searched linearly.
pub struct Memo<K, V> {
    size: usize,
    keys: Vec<K>,
    vals: Vec<V>,
    next: usize,
}

impl<K: PartialEq + Copy, V: Clone> Memo<K, V> {
    pub const fn new(size: usize) -> Self {
        Memo { size, keys: Vec::new(), vals: Vec::new(), next: 0 }
    }

    pub fn get(&self, k: K) -> Option<V> {
        self.keys.iter().position(|x| *x == k).map(|i| self.vals[i].clone())
    }

    pub fn put(&mut self, k: K, v: V) {
        if self.keys.len() < self.size {
            self.keys.push(k);
            self.vals.push(v);
        } else {
            self.keys[self.next] = k;
            self.vals[self.next] = v;
        }
        self.next = (self.next + 1) % self.size;
    }

    pub fn clear(&mut self) {
        self.keys.clear();
        self.vals.clear();
        self.next = 0;
    }
}

/// Look `k` up in a thread-local cache, computing and storing it on a miss.
/// The cache is not borrowed while `f` runs, so `f` may use the same cache.
pub fn cached<K: PartialEq + Copy + 'static, V: Clone + 'static>(
    cache: &'static LocalKey<RefCell<Memo<K, V>>>,
    k: K,
    f: impl FnOnce(K) -> V,
) -> V {
    if let Some(v) = cache.with(|c| c.borrow().get(k)) {
        return v;
    }
    let v = f(k);
    cache.with(|c| c.borrow_mut().put(k, v.clone()));
    v
}
