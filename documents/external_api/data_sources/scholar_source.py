"""
Academic data source implementation
"""

import asyncio
import logging
import math
from typing import Any, Dict, Optional

import aiohttp

from .base import BaseAPI

logger = logging.getLogger("scholar_source")


class ScholarSource(BaseAPI):
    """Academic data source

    Provide academic paper search capabilities based on Serper API.
    """

    def __init__(self, config: Dict[str, Any]):
        """Initialize the academic data source"""
        self.timeout = config["timeout"]
        self.proxy_url = config["external_api_proxy_url"]
        self.headers = {
            "X-Original-Host": config["serper_base_url"],
            "X-Biz-Id": "matrix-agent",
            "X-Request-Timeout": str(config["timeout"] - 5),
        }

    @property
    def source_name(self) -> str:
        """
        Get the name of the data source

        Returns:
            str: The name of the data source
        """
        return "scholar"

    def get_api_info(self) -> Dict[str, Any]:
        """
        Get the basic information of the data source

        Returns:
            Dict[str, Any]: Contains name, description
        """
        return {"name": self.source_name, "description": "Scholar paper search, works like google scholar"}

    async def _fetch_scholar_page(
        self,
        query: str,
        page_size: int,
        page: int,
        start_year: Optional[str],
        end_year: Optional[str],
    ) -> Dict[str, Any]:
        """
        Get a single page of academic paper data

        Args:
            query(str): Search keyword
            page_size(int): Number of items per page
            page(int): Page number
            start_year(str): Start year
            end_year(str): End year

        Returns:
            Dict[str, Any]: Single page of search results
        """
        payload = {"q": query, "page": page, "num": page_size}
        if start_year:
            payload["as_ylo"] = f"publication:{start_year}"
        if end_year:
            payload["as_yhi"] = f"publication:{end_year}"

        request_url = f"{self.proxy_url}/scholar"

        try:
            async with aiohttp.ClientSession(trust_env=True) as session:
                async with session.post(request_url, headers=self.headers, json=payload, timeout=self.timeout) as response:
                    response.raise_for_status()
                    data = await response.json()

            organic = data.get("organic", [])

            results = []
            for item in organic:
                results.append(
                    {
                        "title": item.get("title"),
                        "snippet": item.get("snippet"),
                        "link": item.get("link"),
                        "publicationInfo": item.get("publicationInfo"),
                        "year": item.get("year"),
                        "citedBy": item.get("citedBy"),
                        "pdfUrl": item.get("pdfUrl"),
                    }
                )
            return {"success": True, "data": results}
        except asyncio.TimeoutError:
            error_msg = f"Request timeout (timeout={self.timeout}s)"
            logger.error(f"_fetch_scholar_page error: page={page}, {error_msg}")
            return {"success": False, "error": error_msg}
        except aiohttp.ClientError as e:
            logger.error(f"_fetch_scholar_page error: page={page}, error={e}")
            return {"success": False, "error": str(e)}
        except Exception as e:
            logger.error(f"_fetch_scholar_page error: page={page}, error={e}")
            return {"success": False, "error": str(e)}

    async def search_scholar(
        self,
        query: str,
        num_results: int = 10,
        start_year: Optional[str] = None,
        end_year: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        Search for academic papers.

        Args:
            query(str): Search keywords.
            num_results(int): Number of results to return, default is 10, max is 500.
            start_year(str): Start year, YYYY, default is None.
            end_year(str): End year, YYYY, default is None.

        Returns:
            Dict[str, Any]: Search results, format:
                {
                    "success": True,
                    "data": {
                        "papers": [
                            {
                                "title": "...",
                                "snippet": "...",
                                "link": "...",
                                "publicationInfo": "...",
                                "year": "...",
                                "citedBy": "...",
                                "pdfUrl": "..."
                            }
                        ]
                    }
                }
        """

        # Example:
        #     >>> from external_api.data_sources.client import get_client
        #     >>> client = get_client()
        #     >>> print(f"Start scholar search")
        #     >>> result = await client.scholar.search_scholar(
        #     ...     query="machine learning",
        #     ...     num_results=100,
        #     ...     start_year="2020",
        #     ...     end_year="2023"
        #     ... )
        #     >>> if not result["success"]:
        #     ...     print(f"Search failed: {result['error']}")
        #     ... else:
        #     ...     print(f"Search succeeded, {len(result['data']['papers'])} results returned")
        # """
        try:
            # Limit the maximum number of results
            if num_results > 500:
                num_results = 500

            # Compute the pagination
            MAX_PAGE_SIZE = 20  # maximum number of items per page, the API has a limit
            page_size = min(num_results, MAX_PAGE_SIZE)
            total_pages = math.ceil(num_results / page_size)

            # Request all the pages concurrently
            tasks = []
            for page in range(1, total_pages + 1):
                # The last page may need an adjusted count
                if page == total_pages and num_results % page_size != 0:
                    current_page_size = num_results % page_size
                else:
                    current_page_size = page_size

                tasks.append(
                    self._fetch_scholar_page(
                        query=query,
                        page_size=current_page_size,
                        page=page,
                        start_year=start_year,
                        end_year=end_year,
                    )
                )

            # Wait for all the requests to complete
            results = await asyncio.gather(*tasks)

            # Merge the results
            all_papers = []
            has_error = False
            error_msgs = []
            successful_pages = 0

            for i, result in enumerate(results):
                page_num = i + 1
                if result["success"]:
                    page_results = result["data"]
                    all_papers.extend(page_results)
                    successful_pages += 1
                else:
                    has_error = True
                    error_msgs.append(f"Page {page_num}: {result['error']}")

            # If some of them failed, log the error but still return the data that was fetched successfully
            if has_error:
                logger.warning(f"Some scholar pages failed: {', '.join(error_msgs)}")

            # Limit the number of returned items
            all_papers = all_papers[:num_results]

            return {"success": True, "data": {"papers": all_papers}}
        except Exception as e:
            logger.error(f"search_scholar error: {e}")
            return {"success": False, "error": str(e)}
