// Toast stuff
const toast_container = document.querySelector('.toast-container')
const toast_template = document.getElementById('toast-template')
const title_toast_template = document.getElementById('title-toast-template')

const show_toast = (text, color = "black", bgcolor = "white") => {
    const toast_elem = toast_template.content.cloneNode(true).firstElementChild
    const toast_body = toast_elem.querySelector('.toast-body')
    const toast_button = toast_elem.querySelector('button.btn-close')
    toast_body.textContent = text
    toast_elem.classList.add(`bg-${bgcolor}`)
    toast_body.classList.add(`text-${color}`)
    toast_button.classList.add(`btn-close-${color}`)
    toast_container.appendChild(toast_elem)
    const toast = new bootstrap.Toast(toast_elem)
    toast.show()
}

const show_title_toast = (title, text) => {
    const toast_elem = title_toast_template.content.cloneNode(true).firstElementChild
    const toast_title = toast_elem.querySelector('strong')
    const toast_text = toast_elem.querySelector('.toast-body')
    toast_title.textContent = title
    toast_text.textContent = text
    toast_container.appendChild(toast_elem)
    const toast = new bootstrap.Toast(toast_elem)
    toast.show()
}

// GitHub token support
let github_token = localStorage.getItem('github_token') || null
let token_username = localStorage.getItem('token_username') || null

const get_github_headers = () => github_token
    ? { 'Authorization': `token ${github_token}` }
    : {}

const update_token_ui = () => {
    const token_user_info = document.getElementById('token-user-info')
    if (github_token && token_username) {
        token_user_info.className = 'form-text text-success'
        token_user_info.textContent = `✓ Logged in as ${token_username} — private repos will be included`
    } else {
        token_user_info.className = 'form-text d-none'
        token_user_info.textContent = ''
    }
}

// Applicaton logic
const does_user_exist = async (username, where) => {
    url = (where === 'github') ? `https://api.github.com/users/${username}` : `https://api.gitlab.com/users?username=${username}`
    const r = await fetch(url, { headers: where === 'github' ? get_github_headers() : {} })
    return r.status === 200
}

const get_user_repos = async (username, where) => {
    if (where === 'github' && github_token && username === token_username) {
        // Authenticated as the repo owner: fetch all repos including private ones
        const repos = []
        let page = 1
        while (true) {
            const r = await fetch(
                `https://api.github.com/user/repos?affiliation=owner&per_page=100&page=${page}`,
                { headers: get_github_headers() }
            )
            if (!r.ok) throw new Error('Failed to fetch repositories')
            const data = await r.json()
            if (!Array.isArray(data) || data.length === 0) break
            repos.push(...data)
            if (data.length < 100) break
            page++
        }
        return { items: repos }
    }
    url = (where === 'github') 
        ? `https://api.github.com/search/repositories?q=user:${username}`
        : `https://gitlab.com/api/v4/users/${username}/projects`
    const r = await fetch(url, { headers: where === 'github' ? get_github_headers() : {} })
    return r.json()
}

// input
const main_form = document.getElementById('main-form')
const username_input = document.getElementById('username')
const where_select = document.getElementById('where')
// output
const result_elem = document.getElementById('result')
const repo_badge_template = document.getElementById('repo-badge-template')
const queued_repo_bar = document.getElementById('queued-repo-bar')
const finished_repo_bar = document.getElementById('finished-repo-bar')
const pie_chart = document.getElementById('pie-chart')
const chart_canvas = document.getElementById('chart-canvas')

let chart;
const draw_chart = ()=>{
    if (finished_repos.length === 0) {
        pie_chart.style.display = 'none'
    } else {
        const raw_data = {}
        finished_repos.filter(repo => !repo.ignored).forEach(
            repo => repo.forEach(
                item =>{
                    if (item.language in raw_data) {
                        raw_data[item.language] += item.linesOfCode
                    } else {
                        raw_data[item.language] = item.linesOfCode
                    }
                }
            )
        )
        const {Total, ...locs} = raw_data
        if (pie_chart.style.display === 'none') {
            pie_chart.style.display = 'block'
            setTimeout(() => {
                chart_canvas.scrollIntoView({behavior: 'smooth'})
            }, 100)
        }
        const cutoff = Math.min(0.01 * Total, 100)
        const labels = Object.keys(locs).filter(key => locs[key] > cutoff && key in gh_colors)
        labels.sort((a, b) => locs[b] - locs[a])
        const data = labels.map(key => locs[key])
        const backgroundColor = labels.map(key => gh_colors[key])

        if (!chart) {
            chart = new Chart(chart_canvas, {
                type: 'pie',
                data: {
                    labels,
                    datasets: [{
                        label: 'Lines of Code',
                        data,
                        backgroundColor,
                        hoverOffset: 4,
                        borderJoinStyle: 'round',
                    }]
                },
                options: {
                    plugins: {
                        legend: {
                            position: 'right',
                        }
                    }
                }
            });
        } else {
            chart.data.labels = labels
            chart.data.datasets[0].data = data
            chart.data.datasets[0].backgroundColor = backgroundColor
            chart.update()
        }
    }
}

let spinner;
const finished_repos = [] // contains the actual data

const get_repo_data = async (username, reponame, where) => {
    if (where === 'github' && github_token) {
        // Use GitHub's languages API when a token is available (works for private repos too)
        const url = `https://api.github.com/repos/${username}/${reponame}/languages`
        const r = await fetch(url, { headers: get_github_headers() })
        if (!r.ok) {
            throw new Error(`Error getting repo data for ${username}/${reponame} (${r.statusText})`)
        }
        const data = await r.json()
        const items = Object.entries(data).map(([language, linesOfCode]) => ({ language, linesOfCode }))
        const total = items.reduce((sum, item) => sum + item.linesOfCode, 0)
        items.push({ language: 'Total', linesOfCode: total })
        return items
    }
    const url = `https://api.codetabs.com/v1/loc?${where}=${username}/${reponame}`
    const r = await fetch(url)
    const data = await r.json()
    console.log(r)
    if (r.status === 429) {
        return await get_repo_data(username, reponame, where)
    } else if (!r.ok) {
        throw new WebTransportError(`Error getting repo data for ${username}/${reponame} (${r.statusText})`)
    }
    return data
}

let timeout;
const GITHUB_AUTH_DELAY_MS = 200
const CODETABS_DELAY_MS = 5000
const work_delay = (where) => (where === 'github' && github_token) ? GITHUB_AUTH_DELAY_MS : CODETABS_DELAY_MS
const work = async (username, where) => {
    if (queued_repo_bar.children.length == 0){
        spinner.remove()
        return
    };
    let badge = queued_repo_bar.children.item(0)
    try {
        let repo_data = await get_repo_data(username, badge.dataset.repo, where)
        finished_repos.push(repo_data)
        badge.classList.remove('bg-light')
        badge.classList.add('bg-warning')
        finished_repo_bar.insertBefore(badge, spinner)
        badge.onclick = () => {
            badge.classList.toggle('ignored-repo')
            repo_data.ignored = !repo_data.ignored
            draw_chart()
        }
        draw_chart()
    } catch (e) {
        badge.remove()
        if (e instanceof WebTransportError || e instanceof Error) {
            show_toast(e.message, 'danger', 'black')
        } else {
            console.error(e)
        }
    }
    timeout = setTimeout(work, work_delay(where), username, where)
}

const on_submit = async (_) => {
    username_input.blur()
    const username = username_input.value
    const where = where_select.value
    const user_exists = await does_user_exist(username, where)
    if (user_exists) {
        try {
            const user_repos = (await get_user_repos(username, where)).items
            // Clear old data
            finished_repos.length = 0;
            queued_repo_bar.innerHTML = ''
            finished_repo_bar.innerHTML = '<div class="spinner-border text-warning  mx-2" role="status"><span class="visually-hidden">Loading...</span></div>'
            clearTimeout(timeout)
            spinner = finished_repo_bar.firstElementChild

            user_repos.forEach(repo => {
                const badge = repo_badge_template.content.cloneNode(true).firstElementChild
                badge.dataset.repo = repo.name
                badge.querySelector("div").textContent = repo.name
                queued_repo_bar.appendChild(badge)
            })
            result_elem.classList.remove('d-none')
            draw_chart()
            const delay_secs = work_delay(where) / 1000
            show_title_toast('Success', `Found ${user_repos.length} repos. This will take about ${Math.ceil(user_repos.length * delay_secs)} seconds due to API limits.`)
            await work(username, where)
        } catch (e) {
            console.error(e)
            show_toast('Error getting user repos', 'danger', 'black')
        }
    } else {
        show_toast(`User "${username}" does not exist`, 'danger', 'black')
    }
}

main_form.onsubmit = (e) => {
    e.preventDefault()
    on_submit(e)
}

// GitHub token UI
const github_token_section = document.getElementById('github-token-section')
const github_token_input = document.getElementById('github-token')
const clear_token_btn = document.getElementById('clear-token-btn')

const set_token_section_visibility = () => {
    if (where_select.value === 'github') {
        github_token_section.classList.remove('d-none')
    } else {
        github_token_section.classList.add('d-none')
    }
}

where_select.addEventListener('change', set_token_section_visibility)
set_token_section_visibility()

const apply_token = async (token) => {
    if (!token) {
        github_token = null
        token_username = null
        localStorage.removeItem('github_token')
        localStorage.removeItem('token_username')
        update_token_ui()
        return
    }
    try {
        const r = await fetch('https://api.github.com/user', {
            headers: { 'Authorization': `token ${token}` }
        })
        if (r.ok) {
            const data = await r.json()
            github_token = token
            token_username = data.login
            localStorage.setItem('github_token', token)
            localStorage.setItem('token_username', token_username)
            if (!username_input.value) {
                username_input.value = token_username
            }
            update_token_ui()
        } else {
            show_toast('Invalid GitHub token', 'danger', 'black')
        }
    } catch (e) {
        show_toast('Error validating GitHub token', 'danger', 'black')
    }
}

github_token_input.addEventListener('change', () => apply_token(github_token_input.value.trim()))

clear_token_btn.addEventListener('click', () => {
    github_token_input.value = ''
    apply_token(null)
})

// Restore saved token on page load
if (github_token) {
    github_token_input.value = github_token
    update_token_ui()
    if (!username_input.value && token_username) {
        username_input.value = token_username
    }
}