"""
Base data source class definition

Class inheritance:
BaseApi (base class)
"""
import inspect
from abc import ABC, abstractmethod
from typing import Any, Dict, List
import os


EXCLUDE_METHODS = ['get_capabilities', 'get_api_info', 'source_name', 'get_source_info']

class BaseAPI(ABC):
    """
    Base data source class
    All the data sources must inherit from this class and implement the related methods
    """
    @abstractmethod
    def __init__(self, config: Dict[str, Any]):
        """
        Initialize the data source
        """
        pass

    @property
    @abstractmethod
    def source_name(self) -> str:
        """
        Get the name of the data source

        Returns:
            str: Data source name
        """
        pass

    @abstractmethod
    def get_api_info(self) -> Dict[str, Any]:
        """
        Get the basic information of the data source

        Returns:
            Dict[str, Any]: Contains the following basic information:
                - name: str, data source name
                - description: str, data source description
        """
        pass

    def get_capabilities(self) -> List[Dict[str, Any]]:
        """
        Get the description of all the capabilities of the data source
        The capability descriptions are obtained automatically by scanning the instance methods and their docstrings

        Returns:
            List[Dict[str, Any]]: List of the descriptions of all the methods provided by the data source
        """
        # Get all the public methods (excluding built-in and private methods)
        capabilities = []
        for attr_name in dir(self):
            if not attr_name.startswith('_'):  # exclude private methods
                attr = getattr(self, attr_name)
                if callable(attr) and attr_name not in EXCLUDE_METHODS:
                    # Get the docstring of the method
                    doc = inspect.getdoc(attr)
                    if not doc:  # skip the methods without documentation
                        continue
                    if 'raise NotImplementedError' in inspect.getsource(attr):  # skip the unimplemented methods
                        continue
                    # Get the signature of the method
                    sig = inspect.signature(attr)
                    # Build the capability description
                    capability = {
                        "name": attr_name,
                        "description": doc.split('\n\n')[0] if doc else "",  # take the first paragraph as the short description
                        "parameters": {
                            name: str(param.annotation).replace('typing.', '')
                            for name, param in sig.parameters.items()
                            if name != 'self'
                        },
                        "return_type": str(sig.return_annotation).replace('typing.', ''),
                        "doc": doc  # the full docstring
                    }
                    capabilities.append(capability)
        return capabilities