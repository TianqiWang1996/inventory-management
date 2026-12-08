import { ref } from 'vue'

// Shared submitted-orders state (singleton pattern), persisted to localStorage
// so restocking orders survive page reloads and are visible across views.
const STORAGE_KEY = 'submitted-orders'

const loadFromStorage = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? JSON.parse(raw) : []
  } catch (err) {
    console.error('Failed to read submitted orders from storage:', err)
    return []
  }
}

const submittedOrders = ref(loadFromStorage())

const persist = () => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(submittedOrders.value))
  } catch (err) {
    console.error('Failed to persist submitted orders:', err)
  }
}

export function useSubmittedOrders() {
  // Sequential order number based on how many have been submitted
  const nextOrderNumber = () => {
    const seq = submittedOrders.value.length + 1
    return `RST-2025-${String(seq).padStart(4, '0')}`
  }

  const addSubmittedOrder = (order) => {
    submittedOrders.value.push(order)
    persist()
  }

  const clearSubmittedOrders = () => {
    submittedOrders.value = []
    persist()
  }

  return {
    submittedOrders,
    addSubmittedOrder,
    clearSubmittedOrders,
    nextOrderNumber
  }
}
