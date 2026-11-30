import { delay, http as mock, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { toast } from 'sonner'
import { http } from './request'

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }))

const server = setupServer(
  mock.get('*/api/slow', async () => {
    await delay(200)
    return HttpResponse.json({ ok: true })
  }),
  mock.get('*/api/broken', () => HttpResponse.json({ message: '出错了' }, { status: 500 })),
)
beforeAll(() => server.listen())
afterEach(() => vi.mocked(toast.error).mockClear())
afterAll(() => server.close())

describe('http', () => {
  it('出错时弹出提示', async () => {
    await expect(http.get('/broken')).rejects.toThrow('出错了')
    expect(toast.error).toHaveBeenCalledWith('出错了', { id: '出错了' })
  })

  it('请求被取消（如 React Query 取消过期查询）时不弹出提示', async () => {
    const controller = new AbortController()
    const pending = http.get('/slow', undefined, { signal: controller.signal })
    controller.abort()
    await expect(pending).rejects.toBeDefined()
    expect(toast.error).not.toHaveBeenCalled()
  })
})
