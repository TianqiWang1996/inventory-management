<template>
  <div class="restocking">
    <div class="page-header">
      <h2>{{ t('restocking.title') }}</h2>
      <p>{{ t('restocking.description') }}</p>
    </div>

    <div v-if="loading" class="loading">{{ t('common.loading') }}</div>
    <div v-else-if="error" class="error">{{ error }}</div>
    <div v-else>
      <div v-if="confirmation" class="confirmation-banner">
        {{ confirmation }}
      </div>

      <!-- Budget control -->
      <div class="card budget-card">
        <div class="card-header">
          <h3 class="card-title">{{ t('restocking.budgetLabel') }}</h3>
          <span class="budget-amount">{{ currencySymbol }}{{ budget.toLocaleString() }}</span>
        </div>
        <input
          type="range"
          class="budget-slider"
          :min="0"
          :max="maxBudget"
          :step="500"
          v-model.number="budget"
        />
        <div class="budget-scale">
          <span>{{ currencySymbol }}0</span>
          <span>{{ currencySymbol }}{{ maxBudget.toLocaleString() }}</span>
        </div>
      </div>

      <!-- Summary -->
      <div class="stats-grid">
        <div class="stat-card info">
          <div class="stat-label">{{ t('restocking.totalCost') }}</div>
          <div class="stat-value">{{ currencySymbol }}{{ totalCost.toLocaleString() }}</div>
        </div>
        <div class="stat-card success">
          <div class="stat-label">{{ t('restocking.budgetRemaining') }}</div>
          <div class="stat-value">{{ currencySymbol }}{{ remaining.toLocaleString() }}</div>
        </div>
        <div class="stat-card warning">
          <div class="stat-label">{{ t('restocking.itemsSelected') }}</div>
          <div class="stat-value">{{ recommendations.length }}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">{{ t('restocking.totalUnits') }}</div>
          <div class="stat-value">{{ totalUnits.toLocaleString() }}</div>
        </div>
      </div>

      <!-- Recommendations -->
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">{{ t('restocking.recommendedTitle') }}</h3>
          <button
            class="place-order-btn"
            :disabled="recommendations.length === 0"
            @click="placeOrder"
          >
            {{ t('restocking.placeOrder') }}
          </button>
        </div>

        <div v-if="recommendations.length === 0" class="empty-state">
          {{ t('restocking.noRecommendations') }}
        </div>

        <div v-else class="table-container">
          <table class="restock-table">
            <thead>
              <tr>
                <th>{{ t('restocking.table.item') }}</th>
                <th>{{ t('restocking.table.sku') }}</th>
                <th>{{ t('restocking.table.trend') }}</th>
                <th class="num">{{ t('restocking.table.currentDemand') }}</th>
                <th class="num">{{ t('restocking.table.forecast') }}</th>
                <th class="num">{{ t('restocking.table.gap') }}</th>
                <th class="num">{{ t('restocking.table.unitCost') }}</th>
                <th class="num">{{ t('restocking.table.lineTotal') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="rec in recommendations" :key="rec.item_sku">
                <td>{{ translateProductName(rec.item_name) }}</td>
                <td>{{ rec.item_sku }}</td>
                <td>
                  <span :class="['badge', trendClass(rec.trend)]">{{ t(`restocking.trend.${rec.trend}`) }}</span>
                </td>
                <td class="num">{{ rec.current_demand.toLocaleString() }}</td>
                <td class="num">{{ rec.forecasted_demand.toLocaleString() }}</td>
                <td class="num"><strong>{{ rec.gap.toLocaleString() }}</strong></td>
                <td class="num">{{ currencySymbol }}{{ rec.unit_cost.toLocaleString() }}</td>
                <td class="num"><strong>{{ currencySymbol }}{{ rec.line_total.toLocaleString() }}</strong></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { ref, computed, onMounted } from 'vue'
import { api } from '../api'
import { useI18n } from '../composables/useI18n'
import { useSubmittedOrders } from '../composables/useSubmittedOrders'

const LEAD_TIME_DAYS = 14

export default {
  name: 'Restocking',
  setup() {
    const { t, currentCurrency, translateProductName } = useI18n()
    const { addSubmittedOrder, nextOrderNumber } = useSubmittedOrders()

    const currencySymbol = computed(() => (currentCurrency.value === 'JPY' ? '¥' : '$'))

    const loading = ref(true)
    const error = ref(null)
    const forecasts = ref([])
    const budget = ref(0)
    const confirmation = ref('')

    // Each forecast item with its restock gap and cost to fully close it
    const candidates = computed(() =>
      forecasts.value
        .map(f => {
          const gap = Math.max(f.forecasted_demand - f.current_demand, 0)
          return { ...f, gap, line_total: Math.round(gap * f.unit_cost * 100) / 100 }
        })
        .filter(c => c.gap > 0)
    )

    // Cost to restock every shortfall item in full
    const maxBudget = computed(() => {
      const total = candidates.value.reduce((sum, c) => sum + c.line_total, 0)
      return Math.ceil(total / 1000) * 1000
    })

    // Greedy fill: biggest demand gap first, add whole items that fit the budget
    const recommendations = computed(() => {
      let remainingBudget = budget.value
      const selected = []
      const sorted = [...candidates.value].sort((a, b) => b.gap - a.gap)
      for (const c of sorted) {
        if (c.line_total <= remainingBudget) {
          selected.push(c)
          remainingBudget -= c.line_total
        }
      }
      return selected
    })

    const totalCost = computed(() =>
      Math.round(recommendations.value.reduce((sum, r) => sum + r.line_total, 0) * 100) / 100
    )
    const remaining = computed(() => Math.round((budget.value - totalCost.value) * 100) / 100)
    const totalUnits = computed(() => recommendations.value.reduce((sum, r) => sum + r.gap, 0))

    const trendClass = (trend) => {
      const map = { increasing: 'danger', decreasing: 'success', stable: 'info' }
      return map[trend] || 'info'
    }

    const loadForecasts = async () => {
      try {
        loading.value = true
        forecasts.value = await api.getDemandForecasts()
        // Default budget: about half of what full restock would cost, snapped to the step
        budget.value = Math.round((maxBudget.value / 2) / 500) * 500
      } catch (err) {
        error.value = 'Failed to load demand forecast: ' + err.message
      } finally {
        loading.value = false
      }
    }

    const placeOrder = () => {
      if (recommendations.value.length === 0) return

      const now = new Date()
      const delivery = new Date(now.getTime() + LEAD_TIME_DAYS * 24 * 60 * 60 * 1000)
      const orderNumber = nextOrderNumber()

      addSubmittedOrder({
        id: `rst-${now.getTime()}`,
        order_number: orderNumber,
        customer: 'Internal Restock',
        items: recommendations.value.map(r => ({
          sku: r.item_sku,
          name: r.item_name,
          quantity: r.gap,
          unit_price: r.unit_cost
        })),
        status: 'Submitted',
        order_date: now.toISOString(),
        expected_delivery: delivery.toISOString(),
        lead_time_days: LEAD_TIME_DAYS,
        total_value: totalCost.value
      })

      confirmation.value = t('restocking.orderPlaced', { orderNumber })
    }

    onMounted(loadForecasts)

    return {
      t,
      loading,
      error,
      budget,
      maxBudget,
      recommendations,
      totalCost,
      remaining,
      totalUnits,
      confirmation,
      currencySymbol,
      trendClass,
      translateProductName,
      placeOrder
    }
  }
}
</script>

<style scoped>
.confirmation-banner {
  background: #ecfdf5;
  border: 1px solid #a7f3d0;
  color: #047857;
  padding: 0.875rem 1.25rem;
  border-radius: 8px;
  margin-bottom: 1.5rem;
  font-weight: 500;
}

.budget-card {
  margin-bottom: 1.5rem;
}

.budget-amount {
  font-size: 1.5rem;
  font-weight: 700;
  color: #0f172a;
}

.budget-slider {
  width: 100%;
  margin: 0.5rem 0 0.25rem;
  accent-color: #3b82f6;
  cursor: pointer;
}

.budget-scale {
  display: flex;
  justify-content: space-between;
  font-size: 0.813rem;
  color: #64748b;
}

.place-order-btn {
  background: #3b82f6;
  color: #fff;
  border: none;
  border-radius: 8px;
  padding: 0.5rem 1.25rem;
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.15s;
}

.place-order-btn:hover:not(:disabled) {
  background: #2563eb;
}

.place-order-btn:disabled {
  background: #cbd5e1;
  cursor: not-allowed;
}

.empty-state {
  padding: 2rem;
  text-align: center;
  color: #64748b;
}

.restock-table {
  width: 100%;
  border-collapse: collapse;
}

.restock-table th,
.restock-table td {
  padding: 0.625rem 0.75rem;
  border-bottom: 1px solid #f1f5f9;
  text-align: left;
}

.restock-table th {
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  color: #64748b;
}

.restock-table .num {
  text-align: right;
}
</style>
